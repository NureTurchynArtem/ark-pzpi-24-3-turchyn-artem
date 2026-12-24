import { ActionKeyword } from './action-keyword.entity';
import { ActionParameter } from './action-parameter.entity';
import { Action } from './action.entity';
import { AuditLog } from './audit-log.entity';
import { Certificate } from './certificate.entity';
import { CommandParameter } from './command-parameter.entity';
import { Command } from './command.entity';
import { DeviceEvent } from './device-event.entity';
import { Device } from './device.entity';
import { Role } from './role.entity';
import { Session } from './session.entity';
import { SystemSetting } from './system-setting.entity';
import { User } from './user.entity';

export * from './enums';
export type { RiskFactors } from './command.entity';
export type { DeviceTelemetry } from './device.entity';
export {
  Action,
  ActionKeyword,
  ActionParameter,
  AuditLog,
  Certificate,
  Command,
  CommandParameter,
  Device,
  DeviceEvent,
  Role,
  Session,
  SystemSetting,
  User,
};

/** Усі сутності, які TypeORM відображає на таблиці бази даних */
export const ENTITIES = [
  Role,
  User,
  Device,
  Action,
  ActionParameter,
  ActionKeyword,
  Session,
  Command,
  CommandParameter,
  DeviceEvent,
  AuditLog,
  SystemSetting,
  Certificate,
];
