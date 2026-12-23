import { VISUAL_FIXTURE_SUITE, visualFixtures, type VisualFixture } from "@/lib/visual-fixtures";

function FlexFixture() {
  return (
    <div
      className="visual-fixture-canvas fixture-flex"
      aria-label="Flex free-space distribution fixture"
    >
      <div className="fixture-block fixture-flex-a" aria-label="Flex item A" />
      <div className="fixture-block fixture-flex-b" aria-label="Flex item B" />
      <div className="fixture-block fixture-flex-c" aria-label="Flex item C" />
    </div>
  );
}

function GridFixture() {
  return (
    <div
      className="visual-fixture-canvas fixture-grid"
      aria-label="Grid track distribution fixture"
    >
      <div className="fixture-block fixture-grid-a" aria-label="Grid item A" />
      <div className="fixture-block fixture-grid-b" aria-label="Grid item B" />
      <div className="fixture-block fixture-grid-c" aria-label="Grid item C" />
      <div className="fixture-block fixture-grid-d" aria-label="Grid item D" />
    </div>
  );
}

function PositionedFixture() {
  return (
    <div
      className="visual-fixture-canvas fixture-positioned"
      aria-label="Positioned transform overlap fixture"
    >
      <div className="fixture-block fixture-positioned-a" aria-label="Positioned item A" />
      <div className="fixture-block fixture-positioned-b" aria-label="Positioned item B" />
      <div className="fixture-block fixture-positioned-c" aria-label="Transformed item C" />
    </div>
  );
}

function FixtureCanvas({ fixture }: { fixture: VisualFixture }) {
  if (fixture.id === "flex-free-space") return <FlexFixture />;
  if (fixture.id === "grid-tracks") return <GridFixture />;
  return <PositionedFixture />;
}

export function VisualRegressionFixtures() {
  return (
    <div className="grid gap-6" data-visual-fixture-suite={VISUAL_FIXTURE_SUITE}>
      {visualFixtures.map((fixture) => (
        <article
          key={fixture.id}
          className="grid gap-4 border-t border-border pt-6 md:grid-cols-[minmax(0,1fr)_360px]"
          data-visual-fixture={fixture.id}
          data-fixture-width={fixture.width}
          data-fixture-height={fixture.height}
        >
          <header className="grid content-start gap-1 text-sm">
            <h2 className="font-medium">{fixture.title}</h2>
            <p className="text-muted-foreground">{fixture.description}</p>
            <code className="font-mono text-xs text-muted-foreground">{fixture.id}</code>
          </header>
          <div className="overflow-x-auto">
            <FixtureCanvas fixture={fixture} />
          </div>
        </article>
      ))}
    </div>
  );
}
