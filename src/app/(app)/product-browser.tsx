import Form from "next/form";
import Link from "next/link";
import { MAX_PRODUCT_SEARCH_LENGTH, PRODUCTS_PER_PAGE } from "@/lib/products";

// Search and paging for the marketers' Guidelines and Templates pages, which
// list one section per product. Both are plain links and a GET form, so the
// server does the filtering and the page works before its script loads.

type BrowseState = {
  /** The page these controls are on, e.g. "/guidelines". */
  basePath: string;
  q?: string;
  page: number;
  pageCount: number;
  total: number;
};

function href({
  basePath,
  q,
  page,
}: Pick<BrowseState, "basePath" | "q" | "page">) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/** Narrows the list to products whose name or description matches. */
export function ProductSearch({
  basePath,
  q,
}: {
  basePath: string;
  q?: string;
}) {
  return (
    <Form
      action={basePath}
      role="search"
      className="mt-4 flex flex-wrap items-center gap-2"
    >
      <input
        // Re-created when the search changes, so Clear empties the box.
        key={q ?? ""}
        type="search"
        name="q"
        defaultValue={q ?? ""}
        maxLength={MAX_PRODUCT_SEARCH_LENGTH}
        placeholder="Search products"
        aria-label="Search products by name or description"
        className="w-64 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm shadow-xs outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
      />
      <button
        type="submit"
        className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-brand-50"
      >
        Search
      </button>
      {q && (
        <Link
          href={basePath}
          className="text-sm text-zinc-600 underline-offset-2 hover:underline"
        >
          Clear
        </Link>
      )}
    </Form>
  );
}

/** "Showing 11–20 of 24 products", or why there are none. */
export function ProductCount({ q, page, total }: BrowseState) {
  if (total === 0) {
    return (
      <p className="mt-6 text-sm text-zinc-600 wrap-anywhere">
        {q ? `No products match “${q}”.` : "There are no products yet."}
      </p>
    );
  }
  const first = (page - 1) * PRODUCTS_PER_PAGE + 1;
  const last = Math.min(page * PRODUCTS_PER_PAGE, total);
  return (
    <p className="mt-3 text-sm text-zinc-600 wrap-anywhere" role="status">
      {total <= PRODUCTS_PER_PAGE
        ? `${total} ${total === 1 ? "product" : "products"}`
        : `Showing ${first}–${last} of ${total} products`}
      {q && <> matching “{q}”</>}
    </p>
  );
}

/** Previous and next page links, when there is more than one page. */
export function ProductPager(state: BrowseState) {
  if (state.pageCount <= 1) return null;
  const linkClass =
    "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-brand-50";
  const disabledClass =
    "rounded-md border border-zinc-200 px-3 py-1.5 text-sm font-medium text-zinc-400";

  return (
    <nav
      aria-label="Product pages"
      className="mt-8 flex items-center justify-between gap-3"
    >
      {state.page > 1 ? (
        <Link
          href={href({ ...state, page: state.page - 1 })}
          className={linkClass}
        >
          ← Previous
        </Link>
      ) : (
        <span aria-disabled="true" className={disabledClass}>
          ← Previous
        </span>
      )}
      <span className="text-sm text-zinc-600">
        Page {state.page} of {state.pageCount}
      </span>
      {state.page < state.pageCount ? (
        <Link
          href={href({ ...state, page: state.page + 1 })}
          className={linkClass}
        >
          Next →
        </Link>
      ) : (
        <span aria-disabled="true" className={disabledClass}>
          Next →
        </span>
      )}
    </nav>
  );
}
