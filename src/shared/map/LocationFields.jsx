import { Box } from '@mui/material'
import { FormTextField } from '../ui/FormTextField'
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
        <FormTextField
          fullWidth
          type="number"
          required={required}
          disabled={disabled}
          label="Latitude"
          value={latitude ?? ''}
          fieldError={latitudeError}
          onChange={change(onLatitude)}
          onBlur={() => finish(latitude, onLatitude)}
          slotProps={{ htmlInput: { step: '0.0001', min: -90, max: 90 } }}
        />
        <FormTextField
          fullWidth
          type="number"
          required={required}
          disabled={disabled}
          label="Longitude"
          value={longitude ?? ''}
          fieldError={longitudeError}
          onChange={change(onLongitude)}
          onBlur={() => finish(longitude, onLongitude)}
          slotProps={{ htmlInput: { step: '0.0001', min: -180, max: 180 } }}
        />
      </Box>
    </Box>
  )
}
