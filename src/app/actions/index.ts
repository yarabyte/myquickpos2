/**
 * Side-effect import: registers all createAction() handlers
 * for the deny-by-default CI scanner.
 */
import "@/app/actions/auth";
import "@/app/actions/campaigns";
import "@/app/actions/cash";
import "@/app/actions/catalog";
import "@/app/actions/companies";
import "@/app/actions/customers";
import "@/app/actions/devices";
import "@/app/actions/elevation";
import "@/app/actions/invoices";
import "@/app/actions/lan-hub";
import "@/app/actions/loyalty";
import "@/app/actions/orders";
import "@/app/actions/payments";
import "@/app/actions/print";
import "@/app/actions/quotes";
import "@/app/actions/reservations";
import "@/app/actions/settings";
import "@/app/actions/stats";
import "@/app/actions/tables";
import "@/app/actions/users";
import "@/app/actions/vouchers";
import "@/app/actions/whatsapp-admin";

export { actionRegistry } from "@/lib/action";
