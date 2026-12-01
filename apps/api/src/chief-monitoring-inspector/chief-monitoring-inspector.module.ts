import { Module } from '@nestjs/common';
import { ChiefMonitoringInspectorService } from './chief-monitoring-inspector.service';

@Module({
  providers: [ChiefMonitoringInspectorService],
  exports: [ChiefMonitoringInspectorService],
})
export class ChiefMonitoringInspectorModule {}
