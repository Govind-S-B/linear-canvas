import { z } from "zod";
export const inputSchema = z.object({
  action: z.enum([
    "get",
    "preview",
    "preferences",
    "disconnect",
    "layout",
    "camera",
    "sample",
    "draft",
    "edit",
    "resolve",
    "remove",
    "restore",
    "pull",
    "push",
  ]),
  resolutions:z.record(z.string(),z.enum(["discard","recover"])).optional(),
  direction: z.enum(["pull","push"]).optional(),
  reviewToken:z.string().optional(),
  issueIds:z.array(z.string().uuid()).optional(),
  labelIds:z.array(z.string()).optional(),
  workspaceId: z.string().min(1).optional(),
  defaultTeamId: z.string().optional(),
  importTeamIds: z.array(z.string()).optional(),
  revision: z.number().int().nonnegative().optional(),
  layoutRevision: z.number().int().nonnegative().optional(),
  expected: z
    .object({
      title: z.string().optional(),
      description: z.string().optional(),
      stateId: z.string().optional(),
      teamId: z.string().optional(),
      priority: z.number().optional(),
      labelIds:z.array(z.string()).optional(),
    })
    .optional(),
  camera: z
    .object({
      x: z.number().finite(),
      y: z.number().finite(),
      z: z.number().positive(),
    })
    .optional(),
  id: z.string().uuid().optional(),
  teamId: z.string().optional(),
  title: z.string().trim().min(1).max(1000).optional(),
  description: z.string().max(100000).optional(),
  stateId: z.string().optional(),
  priority: z.number().int().min(0).max(4).optional(),
  choice: z.enum(["local", "remote"]).optional(),
  snapshot: z.unknown().optional(),
});
