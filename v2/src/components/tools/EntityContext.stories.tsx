import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { LimitsPanel, RankLadder, ReliabilityBand, rateReliability } from "./EntityContext";
import { PeerList, type PeerEntity } from "./PeerList";
import { EntityExplorer } from "./EntityExplorer";
import { UscisAccountReader } from "./UscisAccountReader";

/** An employer page's context: how far to trust its rate, its place in the ranking, similar employers, and what the
 *  figures can't say. Sample employers only, the reliability worked out by the site's own rule. */
const peer = (rank: number, name: string, total: number, denied: number): PeerEntity => ({
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  name,
  rank,
  total,
  certified: total - denied,
  denied,
  medianDays: 420,
  medianAnnualWage: 140000,
  state: "CA",
});

const meta = {
  title: "Tools/EntityContext",
  component: ReliabilityBand,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: {
    reliability: rateReliability(480, 20, 3.5),
    baselineDenialPct: 3.5,
    unit: "employers",
    subject: "Sample Employer",
  },
} satisfies Meta<typeof ReliabilityBand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const HowFarToTrustTheRate: Story = {};

export const PlaceInTheRanking: Story = {
  render: () => (
    <RankLadder
      rank={12}
      kindTotal={4800}
      above={peer(11, "Sample Employer Above", 520, 18)}
      below={peer(13, "Sample Employer Below", 490, 15)}
      hrefBase="/perm-employers"
      unit="employers"
    />
  ),
};

export const SimilarEmployers: Story = {
  render: () => (
    <PeerList
      heading="Employers of a similar size"
      note="Sample employers, ranked by PERM cases."
      items={[peer(10, "Sample Peer One", 540, 22), peer(14, "Sample Peer Two", 470, 9)]}
      hrefBase="/perm-employers"
      unit="employers"
    />
  ),
};

export const WhatItCantSay: Story = {
  render: () => (
    <LimitsPanel
      items={[
        { head: "Past filings only", body: "Sponsorship now depends on the job and the employer." },
        { head: "Decided cases", body: "Cases still waiting aren't in the rate." },
      ]}
    />
  ),
};

export const ExploreEmployers: Story = {
  render: () => (
    <EntityExplorer
      kind="employer"
      total={3}
      listTotal={3}
      rows={[1, 2, 3].map((rank) => ({ ...peer(rank, `Sample Employer ${rank}`, 900 - rank * 100, 10 + rank), code: null, recent12m: 300 - rank * 40 }))}
    />
  ),
};

export const ReadYourUscisAccount: Story = { render: () => <UscisAccountReader /> };
