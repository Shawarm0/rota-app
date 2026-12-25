import type { PrismaClient } from "@prisma/client";

// People and businesses in the bin stay in the database for 30 days but don't show up in any search of
// people, businesses, holidays or swaps. A query that names deletedAt itself (even as undefined) sees them.

type Args = { where?: Record<string, unknown> };

const live = ({ args, query }: { args: unknown; query: (args: never) => unknown }) => {
  const a = args as Args;
  return query((a.where && "deletedAt" in a.where ? a : { ...a, where: { ...a.where, deletedAt: null } }) as never);
};

// Things belonging to someone, through the relation given
const ofLive =
  (person: string) =>
  ({ args, query }: { args: unknown; query: (args: never) => unknown }) => {
    const a = args as Args;
    return query({ ...a, where: { AND: [a.where ?? {}, { [person]: { deletedAt: null } }] } } as never);
  };

const reads = <F>(f: F) => ({ findMany: f, findFirst: f, findFirstOrThrow: f, findUnique: f, findUniqueOrThrow: f, count: f, aggregate: f, groupBy: f });
const lists = <F>(f: F) => ({ findMany: f, findFirst: f, count: f });

export function hideBin(client: PrismaClient): PrismaClient {
  return client.$extends({
    query: {
      user: reads(live),
      business: reads(live),
      holidayRequest: lists(ofLive("user")),
      swapRequest: lists(ofLive("requester")),
    },
  } as never) as unknown as PrismaClient;
}
