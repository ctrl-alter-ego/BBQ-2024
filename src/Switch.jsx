const Switch = ({ isOn, handleToggle, labelLeft, labelRight }) => (
  <label className="switch">
    <span aria-hidden="true">{labelLeft}</span>
    <input type="checkbox" role="switch" checked={isOn} onChange={handleToggle} aria-label={`Show temperatures in ${labelRight}`} />
    <span aria-hidden="true">{labelRight}</span>
  </label>
);

export default Switch;
