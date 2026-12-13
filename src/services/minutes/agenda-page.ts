/** @fileoverview Page complete extracted agendas independently of sitting and speech results. */

import { z } from '@cyanheads/mcp-ts-core';
import { AgendaSchema } from './agenda.js';

const count = z.int().nonnegative();

/** Agenda extraction status and a contiguous window over the complete extracted agenda. */
export const AgendaPageSchema = AgendaSchema.extend({
  offset: count.describe('Zero-based position at which the agenda window starts.'),
  total_items: count
    .nullable()
    .describe('Complete extracted agenda item count, or null when header text is unavailable.'),
  returned: count.describe('Number of agenda items on this page.'),
  next_offset: count
    .nullable()
    .describe('Next agenda offset for jpparl_get_meeting, or null when no items follow.'),
});

/** Keep extraction status, unconvened note, and attribution when a requested window has no items. */
export function pageAgenda(
  agenda: z.infer<typeof AgendaSchema>,
  limit: number,
  offsetOrMatch: number | ((item: string) => boolean),
): z.infer<typeof AgendaPageSchema> {
  const offset =
    typeof offsetOrMatch === 'number'
      ? offsetOrMatch
      : Math.max(0, agenda.items.findIndex(offsetOrMatch));
  const items = agenda.items.slice(offset, offset + limit);
  const end = offset + items.length;
  return {
    ...agenda,
    items,
    offset,
    total_items: agenda.status === 'header_unavailable' ? null : agenda.items.length,
    returned: items.length,
    next_offset: end < agenda.items.length ? end : null,
  };
}
