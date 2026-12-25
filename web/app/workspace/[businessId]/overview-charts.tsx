import TaskCharts from "../../../../frontend/src/charts/TaskCharts";
import { type Workspace } from "../../../lib/workspace-contracts";

const format = (value: number) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value);

function Bars({
  items,
  label,
}: {
  items: { name: string; value: number; color: string }[];
  label: string;
}) {
  const min = Math.min(0, ...items.map((i) => i.value)),
    max = Math.max(1, ...items.map((i) => i.value));
  const x = (value: number) => 170 + ((value - min) / (max - min)) * 340;
  return (
    <dl className="overview-bars" aria-label={label}>
      {items.map((item) => (
        <div key={item.name}>
          <dt>{item.name}</dt>
          <dd>
            <span className="overview-bar-track" aria-hidden="true">
              <i style={{ left: `${((x(0) - 170) / 340) * 100}%` }} />
              <span
                style={{
                  left: `${((Math.min(x(0), x(item.value)) - 170) / 340) * 100}%`,
                  width: `${(Math.abs(x(item.value) - x(0)) / 340) * 100}%`,
                  background: item.color,
                }}
              />
            </span>
            <strong>{format(item.value)}</strong>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function OverviewCharts({
  data,
  businessId,
}: {
  data: Workspace;
  businessId: string;
}) {
  const finance = data.finances.data;
  const available = Number(finance?.available);
  const revenue = Number(finance?.revenue);
  const expenses = Number(finance?.expenses);
  const payroll = Number(finance?.monthly_payroll_commitment ?? 0);
  const financeReady =
    !data.finances.error &&
    Boolean(finance) &&
    [available, revenue, expenses, payroll].every(Number.isFinite);

  return (
    <div className="overview-charts">
      <TaskCharts
        records={data.tasks.data}
        businessId={businessId}
        error={data.tasks.error}
      />
      <section className="overview-panel" style={{ gridColumn: "1 / -1" }}>
        <div className="overview-panel-heading">
          <h2>The financial picture</h2>
          <span>Simulator ledger units</span>
        </div>
        {!financeReady ? (
          <div className="overview-empty">
            <h3>Finance snapshot unavailable</h3>
            <p>
              Refresh the workspace to try again. No estimated balance is shown.
            </p>
          </div>
        ) : (
          <Bars
            label="Recorded financial snapshot"
            items={[
              { name: "Available funds", value: available, color: "#ed9e59" },
              { name: "Revenue", value: revenue, color: "#87f5c9" },
              { name: "Expenses", value: expenses, color: "#ef8896" },
              { name: "Monthly payroll", value: payroll, color: "#c97eb8" },
            ]}
          />
        )}
        <p className="overview-caption">
          Current recorded values, not a historical trend. Dataset balances are
          separate.
        </p>
      </section>
    </div>
  );
}
