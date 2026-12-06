import { Capacitor, registerPlugin } from '@capacitor/core';
import { sha256 } from './data-portability/data-portability';

export type NativeDataExportResult =
  | { status: 'SAVED'; sha256: string; bytes: number; uri: string }
  | { status: 'CANCELLED' };

type NativeDataExportPrepared = {
  status: 'PREPARED';
  operationId: string;
  sha256: string;
  bytes: number;
};

interface AgmDataExportPlugin {
  prepareJson(options: { content: string; expectedSha256: string }): Promise<NativeDataExportPrepared>;
  savePreparedJson(options: { operationId: string; fileName: string }): Promise<NativeDataExportResult>;
}

const nativeDataExport = registerPlugin<AgmDataExportPlugin>('AgmDataExport');

export function isNativeAndroidDataExportAvailable() {
  return Capacitor.getPlatform() === 'android';
}

export function saveJsonWithNativeAndroid(options: { fileName: string; content: string }) {
  return sha256(options.content).then((expectedSha256) => {
    console.info('[AGM_EXPORT_TRACE] stage=sha256_ready');
    console.info('[AGM_EXPORT_TRACE] stage=bridge_prepare_start');
    return nativeDataExport.prepareJson({
      content: options.content,
      expectedSha256,
    });
  }).then((prepared) => {
    console.info(`[AGM_EXPORT_TRACE] stage=bridge_prepare_result status=${prepared.status} bytes=${prepared.bytes}`);
    console.info('[AGM_EXPORT_TRACE] stage=bridge_save_start');
    return nativeDataExport.savePreparedJson({
      operationId: prepared.operationId,
      fileName: options.fileName,
    });
  }).then((result) => {
    console.info(`[AGM_EXPORT_TRACE] stage=bridge_save_result status=${result.status}`);
    return result;
  }).catch((error) => {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : 'UNKNOWN';
    console.error(`[AGM_EXPORT_TRACE] stage=bridge_rejected code=${code}`);
    throw error;
  });
}
