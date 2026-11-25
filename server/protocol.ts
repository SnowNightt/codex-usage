import protobuf from 'protobufjs'
import { join, isAbsolute } from 'node:path'

const root = new protobuf.Root()
root.resolvePath = (_, target) =>
  isAbsolute(target) ? target : join(import.meta.dirname, 'proto', target)
root.loadSync('opentelemetry/proto/collector/logs/v1/logs_service.proto')
export const logsMessage = root.lookupType(
  'opentelemetry.proto.collector.logs.v1.ExportLogsServiceRequest',
)
