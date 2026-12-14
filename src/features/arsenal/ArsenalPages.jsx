import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Alert,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined'
import { EntityCard } from '../../shared/ui/EntityCard'
import { EnumChoiceField } from '../../shared/ui/EnumChoiceField'
import { EditorColumn, FormGrid } from '../../shared/ui/FormGrid'
import { IconAction } from '../../shared/ui/IconAction'
import { formModeTitle, StickyBack } from '../../shared/ui/StickyBack'
import { numOrEmpty, parseNum } from '../../shared/ui/stdForm'
import { EMPTY_LIST } from '../../shared/lib/empty'
import { LoadingState } from '../../shared/ui/LoadingState'
import { ExerciseLayout } from '../scenario/ExerciseLayout'
import { useToastStore } from '../feedback/useToastStore'
import { loadArsenalBook, saveArsenalBook } from './arsenalApi'
import { get, post, put } from '../../shared/api/http'
import { listEnumChoices, sortEnumChoices } from '../../shared/api/enumChoices'
import { FunctionalityCodes, hasFunctionality } from '../../shared/auth/functionalityCodes'
import { useSessionStore } from '../session/useSessionStore'
import { loadLandBook } from '../land/landApi'
import { loadAirBook } from '../air/airApi'
import {
  categoryListKey,
  emptyArsenal,
  removeById,
  uid,
  upsertById,
  weaponDependents,
  weaponsForService,
} from './arsenalModel'

function homeForService(service) {
  const code = String(service).toUpperCase()
  if (code === 'LAND') return '/standard/land'
  if (code === 'NAVAL') return '/standard/naval'
  return '/standard/air'
}

/** List of categories or weapons for one service only (used inside Air / Land hubs). */
export function ServiceArsenalList({ sideId, service, kind, canEdit, onOpen }) {
  const push = useToastStore((state) => state.push)
  const [orbat, setOrbat] = useState(undefined)
  const [arsenal, setArsenal] = useState(emptyArsenal())
  const [categories, setCategories] = useState(EMPTY_LIST)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, categoryRows] = await Promise.all([
          loadArsenalBook(sideId),
          kind === 'categories' ? listEnumChoices(categoryListKey(service), sideId) : Promise.resolve(EMPTY_LIST),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setArsenal(loaded.arsenal)
        setCategories(categoryRows)
      } catch (error) {
        if (!live) return
        setOrbat(null)
        setArsenal(emptyArsenal())
        setCategories(EMPTY_LIST)
        push(error?.message || 'Weapons could not be loaded.', 'error')
      }
    })()
    return () => { live = false }
  }, [kind, push, service, sideId])

  if (orbat === undefined) return <LoadingState label="Loading weapons" />
  if (!orbat && kind !== 'categories') {
    return <Alert severity="warning">No standard ORBAT yet.</Alert>
  }

  if (kind === 'categories') {
    return (
      <Stack spacing={0.75}>
        {!categories.length ? <Typography variant="body2" color="text.secondary">No weapon categories yet.</Typography> : null}
        {categories.map((row) => (
          <EntityCard
            key={row.id}
            title={row.label}
            onClick={() => onOpen(row.id)}
            actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpen(row.id)} /> : null}
          />
        ))}
      </Stack>
    )
  }

  const weapons = weaponsForService(arsenal, service)
  return (
    <Stack spacing={0.75}>
      {!weapons.length ? <Typography variant="body2" color="text.secondary">No weapons yet.</Typography> : null}
      {weapons.map((row) => (
        <EntityCard
          key={row.id}
          title={row.name}
          meta={row.props?.potential != null
            ? `${service === 'LAND' ? 'OLI/WEI' : 'P'} ${row.props.potential}`
            : undefined}
          onClick={() => onOpen(row.id)}
          actions={canEdit ? <IconAction label="Edit" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => onOpen(row.id)} /> : null}
        />
      ))}
    </Stack>
  )
}

/**
 * Thin editor for one weapon category. Categories are rows of the
 * air-weapon-category | land-weapon-category | naval-weapon-category enum lists.
 * Only label and availability are edited; "Deactivate" hides it from dropdowns.
 */
function CategoryEditor({ service, homePath }) {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const sideId = searchParams.get('sideId') || ''
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const creating = id === 'new'
  const locked = String(service).toUpperCase()
  const listKey = categoryListKey(locked)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const back = `${homePath}?tab=categories&sideId=${sideId}`

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        if (creating) {
          if (live) setDraft({ label: '', active: true, sideId: Number(sideId) || null })
          return
        }
        const row = await get(`/enums/${listKey}/${id}`)
        if (!live) return
        setDraft({ label: row.label || '', active: Boolean(row.active), sideId: row.sideId ?? (Number(sideId) || null) })
      } catch (error) {
        push(error?.message || 'Category could not be loaded.', 'error')
        navigate(back)
      }
    })()
    return () => { live = false }
  }, [back, creating, id, listKey, navigate, push, sideId])

  if (!draft) return <LoadingState label="Loading category" />

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

  const persist = async (body, message) => {
    setBusy(true)
    try {
      if (creating) await post(`/enums/${listKey}`, body)
      else await put(`/enums/${listKey}/${id}`, body)
      push(message, 'success')
      navigate(back)
    } catch (error) {
      push(error?.message || 'Category could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const save = () => {
    if (!draft.label.trim()) {
      push('Name is required.', 'warning')
      return
    }
    if (!draft.sideId) {
      push('Choose a side.', 'warning')
      return
    }
    persist(
      { label: draft.label.trim(), active: draft.active, sideId: Number(draft.sideId) },
      creating ? 'Category created.' : 'Category saved.',
    )
  }

  const toggleActive = () => persist(
    { label: draft.label.trim(), active: !draft.active, sideId: Number(draft.sideId) },
    draft.active ? 'Category deactivated.' : 'Category activated.',
  )

  return (
    <ExerciseLayout>
      <EditorColumn>
        <StickyBack title={formModeTitle('Category', creating)} onClick={() => navigate(back)} disabled={busy} />
        <TextField size="small" required label="Name" value={draft.label} onChange={(e) => set('label', e.target.value)} />
        <FormControlLabel
          control={<Checkbox checked={draft.active} onChange={(event) => set('active', event.target.checked)} disabled={busy} />}
          label="Available as a choice"
        />
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? (
            <IconAction
              label={draft.active ? 'Deactivate' : 'Activate'}
              icon={draft.active ? <DeleteOutlinedIcon fontSize="small" /> : <SaveOutlinedIcon fontSize="small" />}
              disabled={busy}
              onClick={toggleActive}
            />
          ) : null}
        </Stack>
      </EditorColumn>
    </ExerciseLayout>
  )
}

function WeaponEditor({ service, homePath }) {
  const session = useSessionStore((state) => state.session)
  const serviceCode = String(service).toUpperCase() === 'LAND'
    ? FunctionalityCodes.MANAGE_LAND
    : String(service).toUpperCase() === 'NAVAL'
      ? FunctionalityCodes.MANAGE_NAVAL
      : FunctionalityCodes.MANAGE_AIR
  const canAddEnum = hasFunctionality(session?.functionalities, FunctionalityCodes.MANAGE_ENUMS)
    || hasFunctionality(session?.functionalities, serviceCode)
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const sideId = searchParams.get('sideId') || ''
  const navigate = useNavigate()
  const push = useToastStore((state) => state.push)
  const creating = id === 'new'
  const [orbat, setOrbat] = useState(null)
  const [arsenal, setArsenal] = useState(emptyArsenal())
  const [arms, setArms] = useState(EMPTY_LIST)
  const [categories, setCategories] = useState(EMPTY_LIST)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const locked = String(service).toUpperCase()
  const categoryKey = categoryListKey(locked)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [loaded, armChoices, serviceCats] = await Promise.all([
          loadArsenalBook(sideId),
          locked === 'LAND' ? listEnumChoices('land-arm-type', sideId) : Promise.resolve(EMPTY_LIST),
          listEnumChoices(categoryKey, sideId),
        ])
        if (!live) return
        setOrbat(loaded.orbat)
        setArsenal(loaded.arsenal)
        setArms(armChoices)
        setCategories(serviceCats)
        const existing = loaded.arsenal.weapons.find((row) => String(row.id) === String(id) && String(row.service) === locked)
        if (existing) {
          const props = { ...(existing.props || {}) }
          if (locked === 'LAND') {
            const legacy = props.potential ?? props.oli ?? props.wei ?? 0
            setDraft({ ...existing, service: locked, props: { potential: legacy } })
          } else {
            setDraft({ ...existing, service: locked, props })
          }
        } else {
          setDraft({
            id: uid('wpn'),
            service: locked,
            categoryId: serviceCats[0]?.id || '',
            armTypeId: locked === 'LAND' ? (armChoices[0]?.id || '') : null,
            name: '',
            props: locked === 'LAND' || locked === 'NAVAL'
              ? { potential: 0 }
              : { weight: null, sskp: null, cep: null, rep: null, dep: null },
          })
        }
      } catch (error) {
        push(error?.message || 'Weapon could not be loaded.', 'error')
        navigate(`${homePath}?tab=weapons&sideId=${sideId}`)
      }
    })()
    return () => { live = false }
  }, [id, navigate, push, sideId, locked, homePath, categoryKey])

  if (!draft) return <LoadingState label="Loading weapon" />

  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))
  const setProp = (key, value) => setDraft((current) => ({
    ...current,
    props: { ...(current.props || {}), [key]: value },
  }))

  const save = async () => {
    if (!draft.name.trim() || !draft.categoryId) {
      push('Name and category are required.', 'warning')
      return
    }
    if (!categories.length) {
      push('Create a weapon category first.', 'warning')
      return
    }
    if (locked === 'LAND' && !draft.armTypeId) {
      push('Arm type is required for Land weapons.', 'warning')
      return
    }
    if ((locked === 'LAND' || locked === 'NAVAL') && (draft.props?.potential === '' || draft.props?.potential == null || Number(draft.props.potential) < 0 || !Number.isFinite(Number(draft.props.potential)))) {
      push(locked === 'LAND' ? 'Weapon OLI/WEI must be zero or more.' : 'Weapon potential must be zero or more.', 'warning')
      return
    }
    const dup = arsenal.weapons.find((row) => String(row.service) === locked
      && String(row.name).trim().toLowerCase() === draft.name.trim().toLowerCase()
      && String(row.id) !== String(draft.id))
    if (dup) {
      push('A weapon with this name already exists.', 'warning')
      return
    }
    setBusy(true)
    try {
      const props = locked === 'LAND' || locked === 'NAVAL'
        ? { potential: parseNum(draft.props?.potential) ?? 0 }
        : {
          weight: parseNum(draft.props?.weight),
          sskp: parseNum(draft.props?.sskp),
          cep: parseNum(draft.props?.cep),
          rep: parseNum(draft.props?.rep),
          dep: parseNum(draft.props?.dep),
          legacyType: draft.props?.legacyType || null,
        }
      // eslint-disable-next-line no-unused-vars
      const { armType, ...rest } = draft
      const next = {
        ...arsenal,
        weapons: upsertById(arsenal.weapons, {
          ...rest,
          service: locked,
          categoryId: Number(draft.categoryId),
          name: draft.name.trim(),
          armTypeId: locked === 'LAND' ? Number(draft.armTypeId) || null : null,
          props,
        }),
      }
      await saveArsenalBook(sideId, next, orbat)
      push(creating ? 'Weapon created.' : 'Weapon saved.', 'success')
      navigate(`${homePath}?tab=weapons&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Weapon could not be saved.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const [airLoaded, landLoaded] = await Promise.all([
        loadAirBook(sideId).catch(() => ({ air: { configs: [], compat: [] } })),
        loadLandBook(sideId).catch(() => ({ land: { unitResources: [] } })),
      ])
      const deps = weaponDependents(airLoaded.air, landLoaded.land, draft.id)
      if (deps.length) {
        push(`Cannot delete: still referenced (${deps.slice(0, 3).join('; ')}${deps.length > 3 ? '…' : ''}).`, 'warning')
        setBusy(false)
        return
      }
      const next = { ...arsenal, weapons: removeById(arsenal.weapons, draft.id) }
      await saveArsenalBook(sideId, next, orbat)
      push('Weapon removed.', 'success')
      navigate(`${homePath}?tab=weapons&sideId=${sideId}`)
    } catch (error) {
      push(error?.message || 'Weapon could not be removed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ExerciseLayout>
      <EditorColumn>
        <StickyBack title={formModeTitle('Weapon', creating)} onClick={() => navigate(`${homePath}?tab=weapons&sideId=${sideId}`)} disabled={busy} />
        <TextField size="small" required label="Name" value={draft.name} onChange={(e) => set('name', e.target.value)} />
        <EnumChoiceField
          listKey={categoryKey}
          label="Category"
          required
          options={categories}
          value={draft.categoryId || ''}
          onChange={(cid) => set('categoryId', cid)}
          canAdd={canAddEnum}
          sideId={sideId}
          onAdded={(created) => setCategories((current) => (
            current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
          ))}
        />
        {locked === 'LAND' || locked === 'NAVAL' ? (
          <>
            {locked === 'LAND' ? (
              <EnumChoiceField
                listKey="land-arm-type"
                label="Arm type"
                options={arms}
                required
                value={draft.armTypeId || ''}
                onChange={(armId) => set('armTypeId', armId)}
                canAdd={canAddEnum}
                sideId={sideId}
                onAdded={(created) => setArms((current) => (
                  current.some((row) => String(row.id) === String(created.id)) ? current : sortEnumChoices([...current, created])
                ))}
              />
            ) : null}
            <TextField
              size="small"
              required
              type="number"
              label={locked === 'LAND' ? 'OLI/WEI' : 'Potential'}
              value={numOrEmpty(draft.props?.potential)}
              onChange={(e) => setProp('potential', e.target.value)}
              inputProps={{ min: 0 }}
            />
          </>
        ) : (
          <FormGrid columns={3}>
            <TextField size="small" type="number" label="Weight" value={numOrEmpty(draft.props?.weight)} onChange={(e) => setProp('weight', e.target.value)} />
            <TextField size="small" type="number" label="SSKP" value={numOrEmpty(draft.props?.sskp)} onChange={(e) => setProp('sskp', e.target.value)} />
            <TextField size="small" type="number" label="CEP" value={numOrEmpty(draft.props?.cep)} onChange={(e) => setProp('cep', e.target.value)} />
            <TextField size="small" type="number" label="REP" value={numOrEmpty(draft.props?.rep)} onChange={(e) => setProp('rep', e.target.value)} />
            <TextField size="small" type="number" label="DEP" value={numOrEmpty(draft.props?.dep)} onChange={(e) => setProp('dep', e.target.value)} />
          </FormGrid>
        )}
        <Stack direction="row" spacing={1}>
          <IconAction label={busy ? 'Saving' : 'Save'} icon={<SaveOutlinedIcon fontSize="small" />} variant="contained" disabled={busy} onClick={save} />
          {!creating ? <IconAction label="Delete" icon={<DeleteOutlinedIcon fontSize="small" />} disabled={busy} onClick={remove} /> : null}
        </Stack>
      </EditorColumn>
    </ExerciseLayout>
  )
}

/** Old shared Weapons menu → redirect into Air or Land. */
export function ArsenalHubPage() {
  const [searchParams] = useSearchParams()
  const service = (searchParams.get('service') || 'AIR').toUpperCase()
  const sideId = searchParams.get('sideId') || ''
  const tab = searchParams.get('tab') || 'weapons'
  const home = homeForService(service)
  const qs = new URLSearchParams({ tab, ...(sideId ? { sideId } : {}) }).toString()
  return <Navigate to={`${home}?${qs}`} replace />
}

export function ArsenalCategoryEditorPage() {
  const [searchParams] = useSearchParams()
  const service = (searchParams.get('service') || 'AIR').toUpperCase()
  return <CategoryEditor service={service} homePath={homeForService(service)} />
}

export function ArsenalWeaponEditorPage() {
  const [searchParams] = useSearchParams()
  const service = (searchParams.get('service') || 'AIR').toUpperCase()
  return <WeaponEditor service={service} homePath={homeForService(service)} />
}

export function AirCategoryEditorPage() {
  return <CategoryEditor service="AIR" homePath="/standard/air" />
}

export function AirArsenalWeaponEditorPage() {
  return <WeaponEditor service="AIR" homePath="/standard/air" />
}

export function LandCategoryEditorPage() {
  return <CategoryEditor service="LAND" homePath="/standard/land" />
}

export function LandWeaponEditorPage() {
  return <WeaponEditor service="LAND" homePath="/standard/land" />
}

export function NavalCategoryEditorPage() {
  return <CategoryEditor service="NAVAL" homePath="/standard/naval" />
}

export function NavalWeaponEditorPage() {
  return <WeaponEditor service="NAVAL" homePath="/standard/naval" />
}
