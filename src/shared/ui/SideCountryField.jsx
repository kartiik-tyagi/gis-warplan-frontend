import { SearchSelect } from './SearchSelect'

/** Required country picker used by both side-create forms. */
export function SideCountryField({ options, value, onChange, error, helperText }) {
  return (
    <SearchSelect
      required
      label="Country"
      options={options}
      value={value}
      onChange={onChange}
      getOptionLabel={(country) => country.label}
      getOptionValue={(country) => country.code}
      noOptionsText="No Free Countries"
      error={error}
      helperText={helperText}
    />
  )
}
