export function Botanical() {
  return (
    <div className="botanical" aria-hidden="true">
      <div className="botanical-ring ring-one" />
      <div className="botanical-ring ring-two" />
      <div className="flower flower-one">
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} style={{ transform: `rotate(${i * 45}deg)` }} />
        ))}
        <b />
      </div>
      <div className="flower flower-two">
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} style={{ transform: `rotate(${i * 45}deg)` }} />
        ))}
        <b />
      </div>
      <span className="stem stem-one" />
      <span className="stem stem-two" />
      <span className="leaf leaf-one" />
      <span className="leaf leaf-two" />
      <span className="leaf leaf-three" />
    </div>
  );
}
