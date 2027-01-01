import { z } from 'zod';
import { browserActionSchema, type BrowserAction } from '../browser/browser-action';

export const browserTools = browserActionSchema.options.map((schema) => {
  const { tool, ...argumentsShape } = schema.shape;
  const { $schema, ...parameters } = z.toJSONSchema(z.strictObject(argumentsShape));
  return { type: 'function', function: { name: tool.value, parameters } };
});

const callSchema = z.object({
  type: z.literal('function').optional(),
  function: z.object({ name: z.string(), arguments: z.unknown() }),
});

const argsSchema = z.record(z.string(), z.unknown()).refine(
  (args) => !Object.hasOwn(args, 'tool'),
);

export function parseToolCall(calls: unknown, hosted: boolean): BrowserAction | undefined {
  const parsed = z.tuple([callSchema]).safeParse(calls);
  if (!parsed.success) return;
  const call = parsed.data[0].function;
  let args = call.arguments;
  if (hosted) {
    if (parsed.data[0].type !== 'function') return;
    if (typeof args !== 'string' || args.length > 8192) return;
    try {
      args = JSON.parse(args) as unknown;
    } catch {
      return;
    }
  }
  if (args && typeof args === 'object' && Object.hasOwn(args, '__proto__')) return;
  const fields = argsSchema.safeParse(args);
  if (!fields.success) return;
  const action = browserActionSchema.safeParse({ ...fields.data, tool: call.name });
  return action.success ? action.data : undefined;
}
