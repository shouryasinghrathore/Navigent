import { z } from 'zod';

const id = z.string().uuid();
const url = z.string().max(2048);
export const browserActionSchema = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('navigate'), url }),
  z.strictObject({ tool: z.literal('observe') }),
  z.strictObject({ tool: z.literal('click'), elementId: id }),
  z.strictObject({ tool: z.literal('type'), elementId: id, text: z.string().max(1024) }),
  z.strictObject({ tool: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
  z.strictObject({ tool: z.literal('select'), elementId: id, value: z.string().max(256) }),
  z.strictObject({ tool: z.literal('open_tab'), url }),
  z.strictObject({ tool: z.literal('switch_tab'), tabId: id }),
]);

export type BrowserAction = z.infer<typeof browserActionSchema>;
