import { DynamicModule, Module } from '@nestjs/common';
import { chromium } from 'playwright';
import { APP_CONFIG, AppConfig } from '../config';
import { BROWSER_ENGINE, BrowserService } from './browser.service';

@Module({})
export class BrowserModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: BrowserModule,
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: BROWSER_ENGINE, useValue: chromium },
        BrowserService,
      ],
      exports: [BrowserService],
    };
  }
}
