import type { ReactNode } from 'react';
import { currentPath } from '@/lib/request';

/**
 * `{% form 'type' %}` — renders the same wrapper Haravan emitted (hidden
 * form_type + utf8), posting to the path that handles that form type
 * (app/api/form/…). return_to brings the shopper back to the page the form sat
 * on, where lib/request.ts formState() reads the outcome.
 */
const ACTIONS: Record<string, string> = {
  customer: '/contact',
  contact: '/contact',
  customer_login: '/account/login',
  recover_customer_password: '/account/recover',
  create_customer: '/account/register',
  reset_customer_password: '/account/reset',
  activate_customer_password: '/account/activate',
  customer_address: '/account/addresses',
};

export default async function LiquidForm({
  type,
  action,
  id,
  className,
  returnTo,
  children,
  ...rest
}: {
  type: string;
  action?: string;
  id?: string;
  className?: string;
  returnTo?: string;
  children: ReactNode;
  [attr: `data-${string}`]: string | boolean | undefined;
}) {
  const back = returnTo ?? (await currentPath());
  return (
    <form method="post" action={action ?? ACTIONS[type] ?? '/'} acceptCharset="UTF-8" id={id} className={className} {...rest}>
      <input name="form_type" type="hidden" value={type} />
      <input name="utf8" type="hidden" value="✓" />
      <input name="return_to" type="hidden" value={back} />
      {children}
    </form>
  );
}
