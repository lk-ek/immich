import { getAuthStatusQuery } from '#lib/queries/auth.query.ts';
import { queryClient } from '#lib/queries/client.ts';
import { Route } from '#lib/route.ts';
import { QueryParameter } from '#lib/constants.ts';
import { redirect } from '@sveltejs/kit';
import { authenticate } from '#lib/utils/auth.ts';
import { getFormatter } from '#lib/utils/i18n.ts';
import type { PageLoad } from './$types';

export const load = (async ({ url }) => {
  await authenticate(url);
  const raw = url.searchParams.get(QueryParameter.QUERY);
  const scope = raw && JSON.parse(raw)?.includeLocked;
  const includeLocked = scope === true || scope === 'only';
  let pinExpiresAt: string | undefined;
  if (includeLocked) {
    const status = await queryClient.query(getAuthStatusQuery());
    if (!status.pinCode || !status.isElevated) {
      redirect(307, Route.pinPrompt({ continue: url.pathname + url.search }));
    }
    pinExpiresAt = status.pinExpiresAt;
  }
  const $t = await getFormatter();

  return {
    pinExpiresAt,
    meta: {
      title: $t('search'),
    },
  };
}) satisfies PageLoad;
