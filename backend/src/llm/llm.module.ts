import { DynamicModule, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config';
import { LLM_FETCH, LlmService } from './llm.service';

@Module({})
export class LlmModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: LlmModule,
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: LLM_FETCH, useValue: globalThis.fetch },
        LlmService,
      ],
      exports: [LlmService],
    };
  }
}
