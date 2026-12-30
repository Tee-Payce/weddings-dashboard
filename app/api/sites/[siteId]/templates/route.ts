import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId } from "@/lib/mock/store";

const createSchema = z.object({
  type: z.enum(["invitation", "reminder", "update"]),
  name: z.string().trim().min(2).max(100),
  body: z.string().trim().min(10).max(1500),
  isDefault: z.boolean().default(false),
});

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);

    if (isMockMode()) {
      const templates = getMockStore()
        .templates.filter((t) => t.site_id === siteId)
        .sort((a, b) => {
          if (a.type !== b.type) return a.type.localeCompare(b.type);
          if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
          return b.created_at.localeCompare(a.created_at);
        });
      return NextResponse.json({ templates });
    }

    const sql = getDb();

    const templates = await sql`
      SELECT * FROM public.message_templates
      WHERE site_id = ${siteId}
      ORDER BY type ASC, is_default DESC, created_at DESC
    `;

    return NextResponse.json({ templates });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);
    const body = await req.json().catch(() => null);
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    if (isMockMode()) {
      const store = getMockStore();
      if (parsed.data.isDefault) {
        for (const t of store.templates) {
          if (t.site_id === siteId && t.type === parsed.data.type) {
            t.is_default = false;
          }
        }
      }
      const template = {
        id: newMockId(),
        site_id: siteId,
        type: parsed.data.type,
        name: parsed.data.name,
        body: parsed.data.body,
        is_default: parsed.data.isDefault,
        created_at: new Date().toISOString(),
      };
      store.templates.unshift(template);
      return NextResponse.json({ template }, { status: 201 });
    }

    const sql = getDb();
    if (parsed.data.isDefault) {
      await sql`
        UPDATE public.message_templates
        SET is_default = FALSE
        WHERE site_id = ${siteId} AND type = ${parsed.data.type}
      `;
    }

    const inserted = await sql`
      INSERT INTO public.message_templates (site_id, type, name, body, is_default)
      VALUES (${siteId}, ${parsed.data.type}, ${parsed.data.name}, ${parsed.data.body}, ${parsed.data.isDefault})
      RETURNING *
    `;

    return NextResponse.json({ template: inserted[0] }, { status: 201 });
  } catch (err) {
    return authErrorResponse(err);
  }
}
