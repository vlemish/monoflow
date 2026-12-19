import { discriminatedUnion, strictObject, literal, type infer as Infer } from 'zod/mini';

export const WebviewMessageSchema = discriminatedUnion('type', [
  strictObject({ type: literal('ready'), version: literal(1) }),
  strictObject({ type: literal('connected'), version: literal(1) }),
]);
export const ExtensionMessageSchema = strictObject({
  type: literal('acknowledge'),
  version: literal(1),
});
export type WebviewMessage = Infer<typeof WebviewMessageSchema>;
export type ExtensionMessage = Infer<typeof ExtensionMessageSchema>;
