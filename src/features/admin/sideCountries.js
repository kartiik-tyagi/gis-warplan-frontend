/** Countries not yet allotted to another side; the current side keeps its own choice. */
export function freeCountries(allCountries, sides, currentSideId) {
  const taken = new Set(
    (sides || [])
      .filter((side) => side.kind !== 'alliance' && side.country && String(side.id) !== String(currentSideId || ''))
      .map((side) => side.country),
  )
  return (allCountries || []).filter((country) => !taken.has(country.code))
}
