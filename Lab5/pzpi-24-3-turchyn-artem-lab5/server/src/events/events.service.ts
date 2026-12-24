import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, FindOptionsWhere, Repository } from 'typeorm';
import { CommandsService } from '../commands/commands.service';
import { message } from '../common/i18n/i18n';
import {
  dateRange,
  Page,
  toPage,
  toSkipTake,
} from '../common/utils/query.util';
import { Device, DeviceEvent, DeviceEventType } from '../database/entities';
import { DeviceEventDto } from './dto/device-event.dto';
import { EventsQueryDto } from './dto/events-query.dto';

/** Результат приймання подій від пристрою */
export interface IngestResult {
  received: number;
  accepted: number;
  duplicates: number;
  /** Скільки подій підтвердили команди (дотик або утримання датчика) */
  confirmations: number;
}

/** Події, якими користувач підтверджує або скасовує команду на пристрої */
const CONFIRMATION_EVENTS = [
  DeviceEventType.TOUCH_TAP,
  DeviceEventType.TOUCH_HOLD,
  DeviceEventType.BUTTON_LONG,
];

/** Приймання подій від апаратних помічників і перегляд журналу подій */
@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(DeviceEvent)
    private readonly events: Repository<DeviceEvent>,
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    private readonly dataSource: DataSource,
    private readonly commandsService: CommandsService,
  ) {}

  /**
   * Зберігає пакет подій пристрою. Події впорядковуються за лічильником seq,
   * а повторно надіслані (з тим самим eventUid) пропускаються завдяки ON
   * CONFLICT DO NOTHING. Нові події дотику та утримання застосовуються до
   * команд, що очікують підтвердження.
   */
  async ingest(
    device: Device,
    events: DeviceEventDto[],
  ): Promise<IngestResult> {
    const sorted = [...events].sort((first, second) => first.seq - second.seq);
    const rows = sorted.map((event) => ({
      deviceId: device.id,
      eventUid: event.eventUid,
      seq: event.seq,
      type: event.type,
      value: event.value ?? null,
      commandId: event.commandId ?? null,
      occurredAt: new Date(event.occurredAt),
    }));
    const insertedUids = await this.dataSource.transaction(async (manager) => {
      const insertResult = await manager
        .createQueryBuilder()
        .insert()
        .into(DeviceEvent)
        .values(rows)
        .orIgnore()
        // Рядкова форма RETURNING повертає саме ідентифікатори вставлених подій
        .returning('event_uid')
        .execute();
      await manager.update(
        Device,
        { id: device.id },
        { lastSeenAt: new Date() },
      );
      const inserted = insertResult.raw as Array<{ event_uid: string }>;
      return new Set(inserted.map((row) => row.event_uid));
    });
    const confirmations = await this.applyConfirmations(
      device,
      sorted.filter((event) => insertedUids.has(event.eventUid)),
    );
    return {
      received: events.length,
      accepted: insertedUids.size,
      duplicates: events.length - insertedUids.size,
      confirmations,
    };
  }

  /** Повертає сторінку подій пристрою від останніх до перших */
  async findByDevice(
    deviceId: number,
    query: EventsQueryDto,
  ): Promise<Page<DeviceEvent>> {
    if (!(await this.devices.existsBy({ id: deviceId }))) {
      throw new NotFoundException(message('device.notFound', { id: deviceId }));
    }
    const where: FindOptionsWhere<DeviceEvent> = { deviceId };
    if (query.type) {
      where.type = query.type;
    }
    if (query.from || query.to) {
      where.occurredAt = dateRange(query.from, query.to);
    }
    const result = await this.events.findAndCount({
      where,
      order: { seq: 'DESC' },
      ...toSkipTake(query),
    });
    return toPage(result, query);
  }

  /**
   * Послідовно (у порядку seq) застосовує нові події підтвердження до команд;
   * повертає кількість подій, які змінили стан команди
   */
  private async applyConfirmations(
    device: Device,
    events: DeviceEventDto[],
  ): Promise<number> {
    let applied = 0;
    for (const event of events) {
      if (!event.commandId || !CONFIRMATION_EVENTS.includes(event.type)) {
        continue;
      }
      if (await this.commandsService.applyDeviceEvent(device, event)) {
        applied += 1;
      }
    }
    return applied;
  }
}
