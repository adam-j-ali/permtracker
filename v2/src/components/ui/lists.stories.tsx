import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { PagedList } from "./paged-list";
import { PagedTable } from "./paged-table";
import { Pager } from "./pager";
import { Pagination, PER_PAGE_OPTIONS } from "./pagination";
import { PanelTabs } from "./panel-tabs";
import { ServerPager } from "./server-pager";

/** The ways a long list is shown a page at a time, and panels picked by a row of tabs. The rows are sample data. */
const meta = {
  title: "UI/Lists",
  component: Pagination,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { page: 1, pageCount: 1, onPage: () => {} },
} satisfies Meta<typeof Pagination>;

export default meta;
type Story = StoryObj<typeof meta>;

const FIRMS = Array.from({ length: 30 }, (_, i) => ({ rank: i + 1, name: `Sample law firm ${i + 1}`, cases: 300 - i * 7 }));

function PagesOfGuides() {
  const [page, setPage] = useState(2);
  const [per, setPer] = useState(10);
  return (
    <Pagination
      page={page}
      pageCount={Math.ceil(86 / per)}
      onPage={setPage}
      total={86}
      perPage={per}
      noun="guides"
      per={{ per, setPer, options: PER_PAGE_OPTIONS }}
    />
  );
}

export const PageNumbers: Story = {
  render: () => <PagesOfGuides />,
};

export const TableAPageAtATime: Story = {
  render: () => (
    <PagedTable
      label="Sample law firms by cases filed"
      noun="law firms"
      tableClassName="w-full text-left text-base"
      head={
        <thead>
          <tr>
            <th scope="col" className="px-3 py-2">
              #{" "}
            </th>
            <th scope="col" className="px-3 py-2">
              Law firm{" "}
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              Cases{" "}
            </th>
          </tr>
        </thead>
      }
      rows={FIRMS.map((f) => (
        <tr key={f.rank} className="border-t border-border">
          <td className="px-3 py-2 tabular-nums">{f.rank}</td>
          <td className="px-3 py-2">{f.name}</td>
          <td className="px-3 py-2 text-right tabular-nums">{f.cases}</td>
        </tr>
      ))}
    />
  ),
};

/** The same table with orders to pick above it: the rows reorder, the pager starts again from the first page. */
export const TableWithSorts: Story = {
  render: () => (
    <PagedTable
      label="Sample law firms by cases filed"
      noun="law firms"
      tableClassName="w-full text-left text-base"
      sorts={[
        { label: "Fewest cases", keys: FIRMS.map((f) => f.cases) },
        { label: "Name", keys: FIRMS.map((f) => f.name) },
      ]}
      head={
        <thead>
          <tr>
            <th scope="col" className="px-3 py-2">
              Law firm{" "}
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              Cases{" "}
            </th>
          </tr>
        </thead>
      }
      rows={FIRMS.map((f) => (
        <tr key={f.rank} className="border-t border-border">
          <td className="px-3 py-2">{f.name}</td>
          <td className="px-3 py-2 text-right tabular-nums">{f.cases}</td>
        </tr>
      ))}
    />
  ),
};

export const ListAPageAtATime: Story = {
  render: () => (
    <PagedList
      items={FIRMS}
      noun="law firms"
      listClassName="divide-y divide-border"
      render={(f) => (
        <li key={f.rank} className="py-2 text-base">
          {f.name}{" "}
          <span className="text-soft">{`${f.cases} cases`}</span>
        </li>
      )}
    />
  ),
};

export const PagesByAddress: Story = {
  render: () => (
    <ServerPager
      page={3}
      pageCount={12}
      total={580}
      per={50}
      perOptions={[25, 50, 100]}
      href={(page, per) => `?page=${page}&per=${per}`}
      noun="receipt numbers"
    />
  ),
};

function OlderAndNewer({ loading }: { loading: boolean }) {
  const [page, setPage] = useState(1);
  return (
    <Pager
      id={loading ? "story-pager-loading" : "story-pager"}
      page={page}
      hasPrevious={page > 1}
      hasNext={page < 3}
      loading={loading}
      onPrevious={() => setPage((p) => p - 1)}
      onNext={() => setPage((p) => p + 1)}
      noun="decisions"
      previousLabel="Newer"
      nextLabel="Older"
      buttonClassName="min-h-11 border-2 border-border px-4 font-semibold disabled:opacity-60"
    />
  );
}

export const PreviousAndNext: Story = {
  render: () => <OlderAndNewer loading={false} />,
};

export const PreviousAndNextLoading: Story = {
  render: () => <OlderAndNewer loading />,
};

export const Tabs: Story = {
  render: () => (
    <PanelTabs
      label="Visa kind"
      tabs={[
        { id: "story-iv", label: "Immigrant visas", panel: <p className="text-base">The immigrant visa table goes here.</p> },
        { id: "story-niv", label: "Visitor and work visas", panel: <p className="text-base">The visitor and work visa table goes here.</p> },
        { id: "story-k1", label: "Fiancé visas", panel: <p className="text-base">The fiancé visa table goes here.</p> },
      ]}
    />
  ),
};
