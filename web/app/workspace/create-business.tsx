"use client";
import WorkforceFields from "../../../frontend/src/appearance/WorkforceFields";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBusiness } from "./actions";
import { MOCK_DATA } from "../../lib/mock-simulation-data";
export default function CreateBusiness() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const router = useRouter();
  const [headcount,setHeadcount]=useState(2),[positions,setPositions]=useState([]);
  const [companyName, setCompanyName] = useState("");
  const [industry, setIndustry] = useState("");
  const [startingBudget, setStartingBudget] = useState("10000");
  return (
    <details className="card wide">
      <summary>Create a business</summary>
      <p>
        Start a separate workspace with all five departments. These are
        simulator starting values; importing a dataset uses its own isolated
        scenario.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }} aria-label="1-click startup presets">
        {MOCK_DATA.presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="secondary"
            onClick={() => {
              setCompanyName(`${preset.label} Venture`);
              setIndustry(preset.industry);
              setStartingBudget(String(preset.startingBudget));
            }}
          >
            Preset: {preset.label}
          </button>
        ))}
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            const result = await createBusiness(
              new FormData(event.currentTarget),
            );
            if (result.ok) {
              router.push(`/workspace/${encodeURIComponent(result.id)}`);
              router.refresh();
            } else setError(result.error);
          } catch {
            setError(
              "Connection interrupted. Refresh the business list before creating again.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="company-name">Company name</label>
        <input id="company-name" name="company_name" required maxLength={200} value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
        <label htmlFor="industry">Industry</label>
        <input id="industry" name="industry" required maxLength={100} value={industry} onChange={(e) => setIndustry(e.target.value)} />
        <div className="form-grid">
          <label>
            Starting budget (simulated units)
            <input
              name="starting_budget"
              type="number"
              min="0"
              max="1000000000"
              step="0.01"
              value={startingBudget}
              onChange={(e) => setStartingBudget(e.target.value)}
              required
            />
          </label>
          <label>
            Customers
            <input
              name="starting_customer_base"
              type="number"
              min="0"
              max="1000000000"
              step="1"
              defaultValue="0"
              required
            />
          </label>
          <label>
            Headcount
            <input
              name="starting_headcount"
              type="number"
              min="0"
              max="1000000"
              step="1"
              value={headcount}
              onChange={e=>setHeadcount(Number(e.target.value))}
              required
            />
          </label>
          <label>
            Resource units
            <input
              name="starting_resources"
              type="number"
              min="0"
              max="1000000000"
              step="1"
              defaultValue="100"
              required
            />
          </label>
        </div>
        <WorkforceFields total={headcount} positions={positions} onChange={setPositions}/>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button disabled={busy}>
          {busy ? "Creating…" : "Create workspace"}
        </button>
      </form>
    </details>
  );
}
