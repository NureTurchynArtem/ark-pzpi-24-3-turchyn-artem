import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createPrivateKey, KeyObject, X509Certificate } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/auth.types';
import { message } from '../common/i18n/i18n';
import { encryptText } from '../common/utils/crypto.util';
import { Certificate } from '../database/entities';
import { UploadCertificateDto } from './dto/upload-certificate.dto';

/** За скільки днів до закінчення строку дії сертифікат позначається як такий, що спливає */
const EXPIRY_WARNING_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Стан сертифіката відносно поточного моменту */
export type CertificateState =
  'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'NOT_YET_VALID';

/** Подання сертифіката у відповідях API (без PEM і ключа) */
export interface CertificateView {
  id: number;
  name: string;
  subject: string;
  issuer: string;
  serialNumber: string;
  fingerprint: string;
  validFrom: Date;
  validTo: Date;
  daysLeft: number;
  state: CertificateState;
  hasPrivateKey: boolean;
  createdAt: Date;
}

/**
 * Керування сертифікатами X.509: перевірка формату та відповідності
 * закритого ключа, контроль строку дії, зберігання ключа в зашифрованому
 * вигляді
 */
@Injectable()
export class CertificatesService {
  constructor(
    @InjectRepository(Certificate)
    private readonly certificates: Repository<Certificate>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  /** Повертає сертифікати, упорядковані за датою закінчення строку дії */
  async findAll(): Promise<CertificateView[]> {
    const certificates = await this.certificates.find({
      order: { validTo: 'ASC' },
    });
    return certificates.map((certificate) => this.toView(certificate));
  }

  /** Завантажує сертифікат; ключ (якщо є) має відповідати сертифікату */
  async upload(
    dto: UploadCertificateDto,
    actor: AuthUser,
  ): Promise<CertificateView> {
    const certificate = parseCertificate(dto.certificatePem);
    let privateKeyEncrypted: string | null = null;
    if (dto.privateKeyPem) {
      const privateKey = parsePrivateKey(dto.privateKeyPem);
      if (!certificate.checkPrivateKey(privateKey)) {
        throw new BadRequestException(message('certificate.keyMismatch'));
      }
      privateKeyEncrypted = encryptText(dto.privateKeyPem);
    }
    const subject = formatName(certificate.subject);
    const id = await this.dataSource.transaction(async (manager) => {
      const saved = await manager.save(Certificate, {
        name: dto.name,
        subject,
        issuer: formatName(certificate.issuer),
        serialNumber: certificate.serialNumber,
        fingerprint: certificate.fingerprint256,
        validFrom: new Date(certificate.validFrom),
        validTo: new Date(certificate.validTo),
        certificatePem: certificate.toString(),
        privateKeyEncrypted,
      });
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'CERTIFICATE_UPLOADED',
        entityType: 'Certificate',
        entityId: saved.id,
        details: `${dto.name}: ${subject}`,
      });
      return saved.id;
    });
    return this.toView(await this.findEntity(id));
  }

  /** Видаляє сертифікат */
  async remove(id: number, actor: AuthUser): Promise<void> {
    const certificate = await this.findEntity(id);
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(Certificate, { id });
      await this.auditService.log(manager, {
        userId: actor.id,
        operation: 'CERTIFICATE_DELETED',
        entityType: 'Certificate',
        entityId: id,
        details: certificate.name,
      });
    });
  }

  private async findEntity(id: number): Promise<Certificate> {
    const certificate = await this.certificates.findOneBy({ id });
    if (!certificate) {
      throw new NotFoundException(message('certificate.notFound', { id }));
    }
    return certificate;
  }

  /** Обчислює кількість днів до закінчення строку дії та стан сертифіката */
  private toView(certificate: Certificate): CertificateView {
    const now = Date.now();
    const daysLeft = Math.floor((certificate.validTo.getTime() - now) / DAY_MS);
    let state: CertificateState = 'VALID';
    if (certificate.validFrom.getTime() > now) {
      state = 'NOT_YET_VALID';
    } else if (certificate.validTo.getTime() <= now) {
      state = 'EXPIRED';
    } else if (daysLeft <= EXPIRY_WARNING_DAYS) {
      state = 'EXPIRING_SOON';
    }
    return {
      id: certificate.id,
      name: certificate.name,
      subject: certificate.subject,
      issuer: certificate.issuer,
      serialNumber: certificate.serialNumber,
      fingerprint: certificate.fingerprint,
      validFrom: certificate.validFrom,
      validTo: certificate.validTo,
      daysLeft,
      state,
      hasPrivateKey: certificate.privateKeyEncrypted !== null,
      createdAt: certificate.createdAt,
    };
  }
}

function parseCertificate(pem: string): X509Certificate {
  try {
    return new X509Certificate(pem);
  } catch {
    throw new BadRequestException(message('certificate.invalid'));
  }
}

function parsePrivateKey(pem: string): KeyObject {
  try {
    return createPrivateKey(pem);
  } catch {
    throw new BadRequestException(message('certificate.invalidKey'));
  }
}

/** Перетворює багаторядкове ім'я X.509 (CN=…\nO=…) на рядок «CN=…, O=…» */
function formatName(name: string): string {
  return name.split('\n').join(', ').slice(0, 255);
}
