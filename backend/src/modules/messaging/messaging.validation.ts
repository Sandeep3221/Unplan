import { z } from "zod";

const optionalTrimmed = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(max).nullable().optional()
  );

export const conversationIdParam = z.object({
  id: z.uuid(),
});

export const messageIdParam = z.object({
  id: z.uuid(),
  messageId: z.uuid(),
});

export const attachmentRetrievalParam = z.object({
  messageId: z.uuid(),
  attachmentId: z.uuid(),
});

export const userIdentifierParam = z.object({
  id: z.string().trim().min(1).max(64),
});

export const resourceIdParam = z.object({
  id: z.uuid(),
});

export const directConversationInput = z
  .strictObject({
    recipientUsername: z.string().trim().min(1).max(30).optional(),
    recipientId: z.uuid().optional(),
    initialMessage: optionalTrimmed(500),
    clientMutationId: z.string().trim().min(1).max(80).optional(),
  })
  .refine((data) => Boolean(data.recipientUsername || data.recipientId), {
    message: "Provide recipientUsername or recipientId.",
  });

export const conversationsListQuery = z.object({
  filter: z
    .enum(["all", "direct", "experiences", "communities", "requests", "archived"])
    .default("all"),
  q: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(80).optional()
  ),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(30).default(20),
});

export const messagesListQuery = z.object({
  beforeSeq: z.coerce.number().int().min(1).optional(),
  afterSeq: z.coerce.number().int().min(0).optional(),
  changedSince: z.iso.datetime().transform((value) => new Date(value)).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
}).refine((query) => !query.changedSince || (query.afterSeq !== undefined && query.beforeSeq === undefined), {
  message: "Message reconciliation requires afterSeq without beforeSeq.",
});

export const sendMessageInput = z.strictObject({
  content: optionalTrimmed(2000),
  replyToMessageId: z.uuid().nullable().optional(),
  attachmentIds: z.array(z.uuid()).max(4).optional(),
  clientMutationId: z.string().trim().min(1).max(80),
});

export const editMessageInput = z.strictObject({
  content: z
    .string()
    .trim()
    .min(1, "Message content cannot be empty.")
    .max(2000, "Message cannot exceed 2000 characters."),
});

export const markReadInput = z.strictObject({
  lastReadSeq: z.coerce.number().int().min(0),
});

export const preferencesInput = z
  .strictObject({
    muted: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .refine((data) => data.muted !== undefined || data.archived !== undefined, {
    message: "Provide muted or archived preference.",
  });

export type DirectConversationInput = z.infer<typeof directConversationInput>;
export type ConversationsListQuery = z.infer<typeof conversationsListQuery>;
export type MessagesListQuery = z.infer<typeof messagesListQuery>;
export type SendMessageInput = z.infer<typeof sendMessageInput>;
export type EditMessageInput = z.infer<typeof editMessageInput>;
export type MarkReadInput = z.infer<typeof markReadInput>;
export type PreferencesInput = z.infer<typeof preferencesInput>;
