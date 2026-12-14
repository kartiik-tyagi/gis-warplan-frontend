/** True when an OpenLayers Draw interaction is active on the map. */
export function mapDrawingActive(map) {
  if (!map) return false
  return map.getInteractions().getArray().some(
    (interaction) => interaction.getActive() && typeof interaction.finishDrawing === 'function',
  )
}
