// Copy this file to src/algorithms/ to register the profile in the specimen.
export default {
  id: 'blend',
  label: '多项式混合缓和',
  kind: 'ramp',
  parameters: {
    mix: { label: '混合比例', min: 0, max: 1, step: 0.05, default: 0.5 }
  },
  F(u, { mix }) {
    const cubic = u * u * (3 - 2 * u);
    const quintic = u * u * u * (10 + u * (-15 + 6 * u));
    return cubic + mix * (quintic - cubic);
  }
};
