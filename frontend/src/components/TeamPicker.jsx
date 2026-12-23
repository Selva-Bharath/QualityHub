/* Responsible teams (several) + one analyst per team.
   teams : GET /teams rows  ({id, name, heads, manager, analystOptions:[{id,name,role}]})
   value : [{id, analyst}]  ->  onChange(newValue)
   A team with exactly one possible analyst (its head) gets that analyst automatically;
   with several (e.g. Production: Ilayaraja P / Vinoth M) the PM picks one. */
export default function TeamPicker({ teams, value, onChange, disabled }) {
  const byId = Object.fromEntries(teams.map((t) => [String(t.id), t]));
  const selected = value.map((v) => ({ ...v, team: byId[String(v.id)] })).filter((v) => v.team);

  const autoAnalyst = (t) => (t.analystOptions.length === 1 ? t.analystOptions[0].name : "");
  const toggle = (t) => {
    if (disabled) return;
    const on = value.some((v) => String(v.id) === String(t.id));
    onChange(on ? value.filter((v) => String(v.id) !== String(t.id)) : [...value, { id: t.id, analyst: autoAnalyst(t) }]);
  };
  const setAnalyst = (id, analyst) => onChange(value.map((v) => (String(v.id) === String(id) ? { ...v, analyst } : v)));


  return (
    <div className="team-picker">
      <div className="team-chips">
        {teams.map((t) => {
          const on = value.some((v) => String(v.id) === String(t.id));
          return (
            <button type="button" key={t.id} className={`team-chip ${on ? "on" : ""}`} disabled={disabled} onClick={() => toggle(t)}>
              <span className="tc-check">{on ? "✓" : "+"}</span>{t.name.replace(/ Team$/, "")}
            </button>
          );
        })}
      </div>
      {selected.length > 0 && (
        <div className="team-analysts">
          {selected.map(({ id, analyst, team }) => (
            <div key={id} className="team-choose">
              <span className="tc-team">{team.name.replace(/ Team$/, "")}</span>
              <span className="tc-arrow">→</span>
              {team.analystOptions.length > 1 ? (
                <select value={analyst || ""} disabled={disabled} onChange={(e) => setAnalyst(id, e.target.value)}>
                  <option value="">Choose analyst</option>
                  {team.analystOptions.map((e) => <option key={e.id} value={e.name}>{e.name} — {e.role}</option>)}
                </select>
              ) : team.analystOptions.length === 1 ? (
                <span><b>{team.analystOptions[0].name}</b> <small>{team.analystOptions[0].role}</small></span>
              ) : <span className="tc-none">No head / TL set</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* Stages for the chosen teams: [teamStages (grouped by team), otherStages (no team set)] */
export function stagesForTeams(masters, teamNames) {
  const st = masters.stageTeams || {};
  const own = masters.stages.filter((s) => st[s] && teamNames.includes(st[s]));
  const other = masters.stages.filter((s) => !st[s]); // no team (or a hidden team) -> every team
  return [own, other];
}
