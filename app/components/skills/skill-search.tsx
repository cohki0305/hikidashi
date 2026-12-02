type SkillSearchProps = {
  value: string;
  onChange: (value: string) => void;
};

/** スキルを名前や説明で探す入力欄。 */
export function SkillSearch({ value, onChange }: SkillSearchProps) {
  return (
    <label className="skill-search">
      <span className="sr-only">スキルを探す</span>
      <input
        type="search"
        className="app-input"
        placeholder="名前や説明で探す"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: "100%",
          height: 44,
          padding: "0 14px",
          fontSize: 15,
          fontFamily: "inherit"
        }}
      />
    </label>
  );
}
