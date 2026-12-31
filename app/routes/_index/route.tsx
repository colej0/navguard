import type { LoaderFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>NavGuard</h1>
        <p className={styles.text}>
          Flat-rate backups, visual diffs, and 1-click restore for Shopify
          collections, menus, and URL redirects.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>Snapshots</strong>. Capture smart rules, manual product
            order, nested menus, and redirects.
          </li>
          <li>
            <strong>Change guard</strong>. Diff every edit and alert on
            deletions or major menu/collection changes.
          </li>
          <li>
            <strong>Surgical restore</strong>. Roll back one resource without
            touching the rest of the store.
          </li>
        </ul>
        <p>
          <a href="/terms">Terms of Service</a> · <a href="/privacy">Privacy Policy</a> · <a href="/support">Support</a>
        </p>
      </div>
    </div>
  );
}
