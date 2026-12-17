import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Box } from '@mui/material'
import { RoleEditorPage, RolesListPage, UserEditorPage, UsersListPage } from '../features/admin/AdminPanels'
import { EnumEditorPage, EnumListsPage, EnumValuesPage } from '../features/admin/EnumPages'
import { UnitLevelTypeEditorPage, UnitLevelTypeListPage } from '../features/admin/UnitLevelTypePages'
import { AirAircraftEditorPage, AirHubPage } from '../features/air/AirPages'
import {
  AirArsenalWeaponEditorPage,
  AirCategoryEditorPage,
  ArsenalCategoryEditorPage,
  ArsenalHubPage,
  ArsenalWeaponEditorPage,
  LandCategoryEditorPage,
  LandWeaponEditorPage,
  NavalCategoryEditorPage,
  NavalWeaponEditorPage,
} from '../features/arsenal/ArsenalPages'
import { LandHubPage, LandOperationEditorPage, LandResourceEditorPage } from '../features/land/LandPages'
import {
  LrvHubPage,
  MiscEditorRedirect,
  MiscHubRedirect,
  MiscLrvEditorPage,
  MiscRadarEditorPage,
  MiscSagwEditorPage,
  MiscUavEditorPage,
  MiscUcavEditorPage,
  RadarHubPage,
  SagwHubPage,
  UavHubPage,
  UcavHubPage,
} from '../features/misc/MiscPages'
import {
  NavalAircraftEditorPage,
  NavalHelicopterEditorPage,
  NavalHubPage,
  NavalMineEditorPage,
  NavalSubmarineEditorPage,
  NavalSurfaceEditorPage,
  NavalSystemEditorPage,
} from '../features/naval/NavalPages'
import { NodeTypeEditorPage, NodeTypesListPage } from '../features/admin/NodeTypePages'
import { TeamEditorPage, TeamsListPage } from '../features/admin/TeamsPages'
import { ThemeEditorPage, ThemesListPage } from '../features/admin/ThemesPages'
import { AuditPage } from '../features/audit/AuditPanel'
import { FileEditorPage } from '../features/fileEditor/FileEditorPage'
import { IconsPage } from '../features/icons/IconsAdminPanel'
import { MapLayerEditorPage, MapLayersPage, MapServerEditorPage, MapServersPage } from '../features/map/MapAdminPanel'
import {
  MapImportPage,
  MapLayerGroupEditorPage,
  MapPublishJobDetailPage,
  MapPublishJobsPage,
  MapPublishPage,
  MapStylesPage,
} from '../features/map/MapPublishPanel'
import LoginPage from '../features/login/LoginPage'
import { DemoChrome } from '../features/demo/DemoChrome'
import { MessengerPage } from '../features/demo/MessengerPage'
import { GameEditorPage, GameListPage, GamePreviewPage } from '../features/scenario/GamePages'
import {
  CoscInstructionsEditorPage,
  CoscInstructionsPage,
  NationalTerrainEditorPage,
  NationalTerrainPage,
  RmExecutiveDirectivesEditorPage,
  RmExecutiveDirectivesPage,
  TheatreInstructionsEditorPage,
  TheatreInstructionsPage,
} from '../features/scenario/ExercisePlaceholderPages'
import { ScenarioDetailsPage, ScenarioEditorPage, ScenarioListPage, ScenarioPreviewPage } from '../features/scenario/ScenarioPages'
import { VulnerabilitiesPage, VulnerabilityEditorPage } from '../features/vulnerability/VulnerabilityPages'
import { useChrome } from '../features/session/useChrome'
import { useSessionStore } from '../features/session/useSessionStore'
import { ApplicationMenu } from '../shared/ui/ApplicationMenu'
import { MapToolbar, ShowMapTools } from '../shared/ui/MapToolbar'
import { MapStage } from '../shared/ui/MapStage'
import { StatusFooter } from '../shared/ui/StatusFooter'
import { useMapReadout } from '../shared/map/useMapReadout'
import { readDockEdge, ToolDock, writeDockEdge } from '../shared/ui/ToolDock'
import { ContextStrip, TopBar } from '../shared/ui/TopBar'
import { WorkWindow } from '../shared/ui/WorkWindow'

function Frame() {
  const { panel, closePanel, select } = useChrome()
  const refresh = useSessionStore((state) => state.refresh)
  const [toolsOpen, setToolsOpen] = useState(true)
  const setReadout = useMapReadout((state) => state.setReadout)
  const [dockEdge, setDockEdge] = useState(readDockEdge)
  const placeDock = (edge) => {
    setDockEdge(edge)
    writeDockEdge(edge)
  }
  const dockOnLeft = dockEdge === 'start'

  useEffect(() => {
    refresh().catch(() => {})
  }, [refresh])

  return (
    <Box sx={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', bgcolor: 'background.default', color: 'text.primary' }}>
      <TopBar
        menu={<ApplicationMenu presentation="menu" />}
        leading={<ShowMapTools pressed={toolsOpen} onClick={() => setToolsOpen((open) => !open)} />}
      />
      <ContextStrip />
      {toolsOpen ? <MapToolbar activeId={panel} onSelect={select} /> : null}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: dockEdge === 'bottom' ? 'column' : { xs: 'column', md: 'row' },
          overflow: 'hidden',
        }}
      >
        <Box
          sx={{
            order: dockOnLeft ? { xs: 0, md: 1 } : 0,
            flex: 1,
            minWidth: 0,
            minHeight: dockEdge === 'bottom'
              ? { xs: panel ? '32vh' : 0, md: panel ? '12rem' : 0 }
              : { xs: panel ? '32vh' : 0, md: 0 },
            display: 'flex',
          }}
        >
          <MapStage readout="none" onReadout={setReadout} />
        </Box>
        <ToolDock
          panel={panel}
          onClose={closePanel}
          edge={dockEdge}
          onEdgeChange={placeDock}
          sx={{ order: dockOnLeft ? { xs: 1, md: 0 } : 1 }}
        />
      </Box>
      <StatusFooter />
    </Box>
  )
}

function Workspace() {
  return (
    <Box sx={{ height: '100%', minHeight: 0 }}>
      <Frame />
      <WorkWindow />
      <DemoChrome />
    </Box>
  )
}

export default function Shell() {
  const session = useSessionStore((state) => state.session)
  return (
    <Routes>
      <Route path="/login" element={session ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route element={session ? <Workspace /> : <Navigate to="/login" replace />}>
        <Route path="/" element={null} />
        <Route path="/tools/file-editor" element={<FileEditorPage />} />
        <Route path="/exercise/scenario-details" element={<ScenarioDetailsPage />} />
        <Route path="/exercise/scenarios" element={<ScenarioListPage />} />
        <Route path="/exercise/scenarios/:id/preview" element={<ScenarioPreviewPage />} />
        <Route path="/exercise/scenarios/:id" element={<ScenarioEditorPage />} />
        <Route path="/exercise/rm-executive-directives" element={<RmExecutiveDirectivesPage />} />
        <Route path="/exercise/rm-executive-directives/:id" element={<RmExecutiveDirectivesEditorPage />} />
        <Route path="/exercise/games" element={<GameListPage />} />
        <Route path="/exercise/games/:id/preview" element={<GamePreviewPage />} />
        <Route path="/exercise/games/:id" element={<GameEditorPage />} />
        <Route path="/exercise/national-terrain" element={<NationalTerrainPage />} />
        <Route path="/exercise/national-terrain/:id" element={<NationalTerrainEditorPage />} />
        <Route path="/exercise/cosc-instructions" element={<CoscInstructionsPage />} />
        <Route path="/exercise/cosc-instructions/:id" element={<CoscInstructionsEditorPage />} />
        <Route path="/exercise/theatre-instructions" element={<TheatreInstructionsPage />} />
        <Route path="/exercise/theatre-instructions/:id" element={<TheatreInstructionsEditorPage />} />
        <Route path="/va-vp" element={<VulnerabilitiesPage />} />
        <Route path="/va-vp/:id" element={<VulnerabilityEditorPage />} />
        <Route path="/map/servers" element={<MapServersPage />} />
        <Route path="/map/servers/:id" element={<MapServerEditorPage />} />
        <Route path="/map/layers" element={<MapLayersPage />} />
        <Route path="/map/layers/:id" element={<MapLayerEditorPage />} />
        <Route path="/map/publish" element={<MapPublishPage />} />
        <Route path="/map/publish/jobs" element={<MapPublishJobsPage />} />
        <Route path="/map/publish/jobs/:id" element={<MapPublishJobDetailPage />} />
        <Route path="/map/import" element={<MapImportPage />} />
        <Route path="/map/layer-groups" element={<Navigate to="/map/layers" replace />} />
        <Route path="/map/layer-groups/:id" element={<MapLayerGroupEditorPage />} />
        <Route path="/map/styles" element={<MapStylesPage />} />
        <Route path="/map/settings" element={<Navigate to="/map/servers" replace />} />
        <Route path="/map/catalog" element={<Navigate to="/map/servers" replace />} />
        <Route path="/standard/teams" element={<TeamsListPage />} />
        <Route path="/standard/teams/:id" element={<TeamEditorPage />} />
        <Route path="/standard/themes" element={<ThemesListPage />} />
        <Route path="/standard/themes/:id" element={<ThemeEditorPage />} />
        <Route path="/standard/node-types" element={<NodeTypesListPage />} />
        <Route path="/standard/node-types/:id" element={<NodeTypeEditorPage />} />
        <Route path="/standard/enums" element={<EnumListsPage />} />
        <Route path="/standard/enums/unit-level-type" element={<UnitLevelTypeListPage />} />
        <Route path="/standard/enums/unit-level-type/new" element={<UnitLevelTypeEditorPage />} />
        <Route path="/standard/enums/unit-level-type/:id" element={<UnitLevelTypeEditorPage />} />
        <Route path="/standard/enums/:list/new" element={<EnumEditorPage />} />
        <Route path="/standard/enums/:list/:id" element={<EnumEditorPage />} />
        <Route path="/standard/enums/:list" element={<EnumValuesPage />} />
        <Route path="/standard/air" element={<AirHubPage />} />
        <Route path="/standard/air/aircraft/:id" element={<AirAircraftEditorPage />} />
        <Route path="/standard/air/categories/:id" element={<AirCategoryEditorPage />} />
        <Route path="/standard/air/weapons/:id" element={<AirArsenalWeaponEditorPage />} />
        <Route path="/standard/weapons" element={<ArsenalHubPage />} />
        <Route path="/standard/weapons/categories/:id" element={<ArsenalCategoryEditorPage />} />
        <Route path="/standard/weapons/weapons/:id" element={<ArsenalWeaponEditorPage />} />
        <Route path="/standard/land" element={<LandHubPage />} />
        <Route path="/standard/land/categories/:id" element={<LandCategoryEditorPage />} />
        <Route path="/standard/land/weapons/:id" element={<LandWeaponEditorPage />} />
        <Route path="/standard/land/resources/:id" element={<LandResourceEditorPage />} />
        <Route path="/standard/land/operations/:id" element={<LandOperationEditorPage />} />
        <Route path="/standard/naval" element={<NavalHubPage />} />
        <Route path="/standard/naval/aircraft/:id" element={<NavalAircraftEditorPage />} />
        <Route path="/standard/naval/helicopters/:id" element={<NavalHelicopterEditorPage />} />
        <Route path="/standard/naval/surface/:id" element={<NavalSurfaceEditorPage />} />
        <Route path="/standard/naval/submarines/:id" element={<NavalSubmarineEditorPage />} />
        <Route path="/standard/naval/systems/:id" element={<NavalSystemEditorPage />} />
        <Route path="/standard/naval/mines/:id" element={<NavalMineEditorPage />} />
        <Route path="/standard/naval/categories/:id" element={<NavalCategoryEditorPage />} />
        <Route path="/standard/naval/weapons/:id" element={<NavalWeaponEditorPage />} />
        <Route path="/standard/lrv" element={<LrvHubPage />} />
        <Route path="/standard/lrv/:id" element={<MiscLrvEditorPage />} />
        <Route path="/standard/radars" element={<RadarHubPage />} />
        <Route path="/standard/radars/:id" element={<MiscRadarEditorPage />} />
        <Route path="/standard/sagw" element={<SagwHubPage />} />
        <Route path="/standard/sagw/:id" element={<MiscSagwEditorPage />} />
        <Route path="/standard/uav" element={<UavHubPage />} />
        <Route path="/standard/uav/:id" element={<MiscUavEditorPage />} />
        <Route path="/standard/ucav" element={<UcavHubPage />} />
        <Route path="/standard/ucav/:id" element={<MiscUcavEditorPage />} />
        <Route path="/standard/misc" element={<MiscHubRedirect />} />
        <Route path="/standard/misc/lrv/:id" element={<MiscEditorRedirect catalogue="lrv" />} />
        <Route path="/standard/misc/radars/:id" element={<MiscEditorRedirect catalogue="radars" />} />
        <Route path="/standard/misc/sagw/:id" element={<MiscEditorRedirect catalogue="sagw" />} />
        <Route path="/standard/misc/uav/:id" element={<MiscEditorRedirect catalogue="uav" />} />
        <Route path="/standard/misc/ucav/:id" element={<MiscEditorRedirect catalogue="ucav" />} />
        <Route path="/records/audit" element={<AuditPage />} />
        <Route path="/records/icons" element={<IconsPage />} />
        <Route path="/access/users" element={<UsersListPage />} />
        <Route path="/access/users/:id" element={<UserEditorPage />} />
        <Route path="/access/roles" element={<RolesListPage />} />
        <Route path="/access/roles/:id" element={<RoleEditorPage />} />
        <Route path="/demo/messenger" element={<MessengerPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
