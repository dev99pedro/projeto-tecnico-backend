import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'node:path';
import { ApiCepsController, CepsController } from './ceps/ceps.controller';
import { CepDataService } from './ceps/cep-data.service';
import { CepsService } from './ceps/ceps.service';
import { TelemetryInterceptor } from './common/interceptors/telemetry.interceptor';
import { TelemetryLogService } from './common/services/telemetry-log.service';

@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'public'),
      exclude: ['/api*', '/ceps*'],
    }),
  ],
  controllers: [CepsController, ApiCepsController],
  providers: [
    CepDataService,
    CepsService,
    TelemetryLogService,
    {
      provide: APP_INTERCEPTOR,
      useClass: TelemetryInterceptor,
    },
  ],
})
export class AppModule {}
