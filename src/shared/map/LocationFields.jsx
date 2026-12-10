import { Box, TextField } from '@mui/material'
import { LocationPickIcon, useSharedMapPick } from './PickOnMap'
import { clampCoordinateText, roundCoordinate } from './useLocationPick'

/**
 * Latitude and longitude beside one map-pick icon.
 * The icon's hover text is "Location". A picked or finished value keeps at most four decimal places.
 */
export function LocationFields({
  latitude,
  longitude,
  onLatitude,
  onLongitude,
  required = false,
  disabled = false,
  latitudeError,
  longitudeError,
}) {
  const owner = useSharedMapPick((point) => {
    onLatitude(point.latitude)
    onLongitude(point.longitude)
  })

  const change = (setter) => (event) => setter(clampCoordinateText(event.target.value))
  const finish = (value, setter) => {
    if (value === '' || value == null || value === '-' || value === '.' || value === '-.') return
    const rounded = roundCoordinate(value)
    if (rounded != null) setter(rounded)
  }

  return (
    <Box
      sx={{
        containerType: 'inline-size',
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        width: '100%',
        minWidth: 0,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
        <LocationPickIcon owner={owner} disabled={disabled} />
      </Box>
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'grid',
          gridTemplateColumns: '1fr',
          gap: 1,
          '@container (min-width: 22rem)': {
            gridTemplateColumns: '1fr 1fr',
          },
        }}
      >
        <TextField
          size="small"
          fullWidth
          type="number"
          required={required}
          disabled={disabled}
          label="Latitude"
          value={latitude ?? ''}
          error={Boolean(latitudeError)}
          helperText={latitudeError || undefined}
          onChange={change(onLatitude)}
          onBlur={() => finish(latitude, onLatitude)}
          slotProps={{ htmlInput: { step: '0.0001', min: -90, max: 90 } }}
        />
        <TextField
          size="small"
          fullWidth
          type="number"
          required={required}
          disabled={disabled}
          label="Longitude"
          value={longitude ?? ''}
          error={Boolean(longitudeError)}
          helperText={longitudeError || undefined}
          onChange={change(onLongitude)}
          onBlur={() => finish(longitude, onLongitude)}
          slotProps={{ htmlInput: { step: '0.0001', min: -180, max: 180 } }}
        />
      </Box>
    </Box>
  )
}
