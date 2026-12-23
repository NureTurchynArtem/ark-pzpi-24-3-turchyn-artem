import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { message } from '../../common/i18n/i18n';
import {
  decryptText,
  hmacSha256,
  safeCompareHex,
  sha256,
} from '../../common/utils/crypto.util';
import { Device, DeviceStatus } from '../../database/entities';
import { SettingsService } from '../../settings/settings.service';
import { AuthenticatedRequest } from '../auth.types';

/** Допустиме відхилення часової мітки підписаного запиту пристрою (±5 хв) */
const MAX_CLOCK_SKEW_SECONDS = 300;
const UNSIGNED_INT_PATTERN = /^\d{1,18}$/;

/**
 * Автентифікує апаратний помічник двома способами:
 * 1) Підписаний запит HMAC-SHA256 (X-Device-Serial, X-Device-Timestamp,
 *    X-Device-Nonce, X-Device-Signature) — секретний ключ мережею не
 *    передається, а часове вікно та монотонний лічильник захищають від
 *    повторного відтворення;
 * 2) Прямий ключ X-Device-Key (для сумісності зі Swagger і тестовим
 *    клієнтом, якщо в налаштуваннях device.defaults.requireSignature = false).
 */
@Injectable()
export class DeviceKeyGuard implements CanActivate {
  constructor(
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    private readonly settingsService: SettingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const signature = request.header('x-device-signature');
    const serial = request.header('x-device-serial');

    if (signature || serial) {
      request.device = await this.verifySignedRequest(request);
      return true;
    }

    const defaults = await this.settingsService.get('device.defaults');
    if (defaults.requireSignature) {
      throw new UnauthorizedException(message('device.signatureRequired'));
    }

    request.device = await this.verifyPlainKey(request);
    return true;
  }

  /**
   * Перевіряє HMAC-SHA256 підпис запиту пристрою, часове вікно та
   * монотонність лічильника nonce з атомарним оновленням у БД
   */
  private async verifySignedRequest(
    request: AuthenticatedRequest,
  ): Promise<Device> {
    const serial = request.header('x-device-serial')?.trim();
    const timestampRaw = request.header('x-device-timestamp')?.trim();
    const nonceRaw = request.header('x-device-nonce')?.trim();
    const signature = request.header('x-device-signature')?.trim();

    if (!serial || !timestampRaw || !nonceRaw || !signature) {
      throw new UnauthorizedException(
        message('device.missingSignatureHeaders'),
      );
    }

    if (
      !UNSIGNED_INT_PATTERN.test(timestampRaw) ||
      !UNSIGNED_INT_PATTERN.test(nonceRaw)
    ) {
      throw new UnauthorizedException(message('device.invalidSignature'));
    }

    const timestampSec = Number(timestampRaw);
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - timestampSec) > MAX_CLOCK_SKEW_SECONDS) {
      throw new UnauthorizedException(message('device.timestampExpired'));
    }

    const device = await this.devices
      .createQueryBuilder('device')
      .addSelect(['device.keyEncrypted', 'device.lastNonce'])
      .where('device.serialNumber = :serial', { serial })
      .getOne();

    if (
      !device ||
      device.status !== DeviceStatus.ACTIVE ||
      !device.keyEncrypted
    ) {
      throw new UnauthorizedException(message('device.invalidKey'));
    }

    const nonce = BigInt(nonceRaw);
    const lastNonce = BigInt(device.lastNonce ?? '0');
    if (nonce <= lastNonce) {
      throw new UnauthorizedException(message('device.replayDetected'));
    }

    const deviceKey = decryptText(device.keyEncrypted);
    const path = request.originalUrl.split('?')[0];
    const bodyHash = sha256(request.rawBody ?? '');
    const canonical = [
      request.method.toUpperCase(),
      path,
      timestampRaw,
      nonceRaw,
      bodyHash,
    ].join('\n');
    const expected = hmacSha256(deviceKey, canonical);

    if (!safeCompareHex(signature, expected)) {
      throw new UnauthorizedException(message('device.invalidSignature'));
    }

    // Атомарна перевірка і запис лічильника захищає від паралельного повтору
    const updateResult = await this.devices
      .createQueryBuilder()
      .update(Device)
      .set({ lastNonce: nonce.toString() })
      .where('id = :id AND last_nonce < :nonce', {
        id: device.id,
        nonce: nonce.toString(),
      })
      .execute();

    if ((updateResult.affected ?? 0) === 0) {
      throw new UnauthorizedException(message('device.replayDetected'));
    }

    device.keyEncrypted = null;
    device.lastNonce = nonce.toString();
    return device;
  }

  /** Перевіряє секретний ключ пристрою із заголовка X-Device-Key */
  private async verifyPlainKey(request: AuthenticatedRequest): Promise<Device> {
    const deviceKey = request.header('x-device-key');
    if (!deviceKey) {
      throw new UnauthorizedException(message('device.missingKey'));
    }
    const device = await this.devices.findOne({
      where: { keyHash: sha256(deviceKey) },
    });
    if (!device || device.status !== DeviceStatus.ACTIVE) {
      throw new UnauthorizedException(message('device.invalidKey'));
    }
    return device;
  }
}
