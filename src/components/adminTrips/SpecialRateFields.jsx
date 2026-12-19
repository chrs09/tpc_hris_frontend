// Special trip (ST- code) rate: what the driver and each helper get for
// this one trip, in place of the category / lane rate, and why. Used on
// Trip Dispatch and when changing it later (SpecialRateModal).
const SpecialRateFields = ({
  title = "Special trip rate",
  driverRate,
  onDriverRate,
  helperRate,
  onHelperRate,
  note,
  onNote,
  showHelper = true,
  required = false,
  inputClassName = "",
}) => (
  <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
    <p className="text-sm font-semibold text-fg">{title}</p>
    <p className="mb-3 text-xs text-fg-subtle">
      {required
        ? "This location has no rate. Type what this trip pays."
        : "Optional. Leave blank to pay the normal rate."}{" "}
      Paid per trip (1st or next), all as basic.
    </p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-fg">
          Driver rate{required && <span className="text-danger"> *</span>}
        </span>
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={driverRate}
          onChange={(e) => onDriverRate(e.target.value)}
          placeholder="e.g. 600"
          className={inputClassName}
        />
      </label>
      {showHelper && (
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-fg">Helper rate (each)</span>
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={helperRate}
            onChange={(e) => onHelperRate(e.target.value)}
            placeholder="e.g. 400"
            className={inputClassName}
          />
        </label>
      )}
      <label className="block text-sm sm:col-span-2">
        <span className="mb-1 block font-medium text-fg">
          Reason{(driverRate !== "" || helperRate !== "") && <span className="text-danger"> *</span>}
        </span>
        <input
          type="text"
          maxLength={255}
          value={note}
          onChange={(e) => onNote(e.target.value)}
          placeholder="e.g. Emergency pull-out, no lane rate yet"
          className={inputClassName}
        />
      </label>
    </div>
  </div>
);

export default SpecialRateFields;
