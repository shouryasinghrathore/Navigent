import { DynamicModule, Module } from '@nestjs/common';
import { BrowserModule } from './browser/browser.module';
import { AppConfig } from './config';
import { HealthController } from './health.controller';
import { LlmModule } from './llm/llm.module';

@Module({ controllers: [HealthController] })
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [BrowserModule.register(config), LlmModule.register(config)],
    };
  }
}
