"use server";

export {
  createZoneAction,
  createTableAction,
  softDeleteTableAction as deleteTableAction,
  listFloorPlanAction,
  updateZoneAction,
  reorderZonesAction,
  softDeleteZoneAction,
  updateTableAction,
  setTableStatusAction,
} from "@/app/actions/tables";
