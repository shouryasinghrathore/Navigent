import { DynamicModule, Module } from '@nestjs/common';
import { BrowserModule } from './browser/browser.module';
import { AppConfig } from './config';
import { HealthController } from './health.controller';

@Module({ controllers: [HealthController] })
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [BrowserModule.register(config)],
    };
  }
}
