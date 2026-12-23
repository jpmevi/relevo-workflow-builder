import { edgeId } from "@/engine/graph";
import { COLUMN, ROW } from "@/engine/arrange";
import { ref, text, type FlowEdge, type FlowNode, type Graph, type InputField, type Port, type Value } from "@/engine/types";

export type Lang = "en" | "es";
export const templateKeys = ["order", "lead", "stock", "report"] as const;
export type TemplateKey = (typeof templateKeys)[number];
export type Template = { key: TemplateKey; name: string; graph: Graph; /** Block that fails on purpose, and how many times. */ chaos: { node: string; fails: number } | null };

const at = (c: number, r: number) => ({ x: c * COLUMN, y: r * ROW });
const edge = (source: string, target: string, port: Port = "out"): FlowEdge => ({ id: edgeId(source, port, target), source, target, port });
const field = (key: string, label: string, type: InputField["type"], sample: string, required = true): InputField => ({ key, label, type, sample, required });
const mix = (...parts: (string | ReturnType<typeof ref>)[]): Value => parts.map((p) => (typeof p === "string" ? { t: "text", v: p } : p));

export function template(key: TemplateKey, lang: Lang): Template {
  const t = (en: string, es: string) => (lang === "es" ? es : en);
  switch (key) {
    case "order": {
      const nodes: FlowNode[] = [
        { id: "order", type: "form", name: t("Order arrives", "Llega un pedido"), ...at(0, 0), config: { title: t("New order", "Nuevo pedido"), fields: [
          field("customer", t("Customer", "Cliente"), "text", "Lucía Méndez"),
          field("item", t("Item", "Producto"), "text", t("Coffee beans, 12 bags", "Café en grano, 12 bolsas")),
          field("total", t("Total (USD)", "Total (USD)"), "number", "148"),
        ] } },
        { id: "over100", type: "condition", name: t("Over $100?", "¿Pasa de $100?"), ...at(1, 0), config: { match: "all", rules: [{ left: [ref("order", "total")], op: "gt", right: text("100") }] } },
        { id: "invoice", type: "pdf", name: t("Create invoice", "Crear factura"), x: 2 * COLUMN, y: -112, config: {
          heading: text(t("Invoice", "Factura")), to: [ref("order", "customer")], concept: [ref("order", "item")], amount: [ref("order", "total")],
          note: text(t("Thank you for your order.", "Gracias por tu pedido.")) } },
        { id: "orders", type: "table", name: t("Save the order", "Guardar el pedido"), ...at(3, 0), config: { table: t("Orders", "Pedidos"), columns: [
          { key: t("customer", "cliente"), value: [ref("order", "customer")] }, { key: "total", value: [ref("order", "total")] },
        ] } },
        { id: "team", type: "notify", name: t("Tell the team", "Avisar al equipo"), ...at(4, 0), config: {
          title: mix(t("New order from ", "Nuevo pedido de "), ref("order", "customer")), message: mix(ref("order", "item"), t(" for $", " por $"), ref("order", "total")) } },
      ];
      return { key, name: t("Order to invoice", "Pedido a factura"), chaos: { node: "invoice", fails: 2 }, graph: { nodes, edges: [
        edge("order", "over100"), edge("over100", "invoice", "yes"), edge("over100", "orders", "no"), edge("invoice", "orders"), edge("orders", "team"),
      ] } };
    }
    case "lead": {
      const nodes: FlowNode[] = [
        { id: "request", type: "form", name: t("Client request", "Solicitud de cliente"), ...at(0, 0), config: { title: t("Tell us what you need", "Cuéntanos qué necesitas"), fields: [
          field("name", t("Name", "Nombre"), "text", "Marco Rivas"), field("email", t("Email", "Correo"), "email", "marco@example.com"),
          field("budget", t("Budget (USD)", "Presupuesto (USD)"), "number", "4500"),
        ] } },
        { id: "tidy", type: "transform", name: t("Tidy the data", "Ordenar los datos"), ...at(1, 0), config: { outputs: [
          { key: "email", op: "lower", a: [ref("request", "email")], b: [] }, { key: "budget", op: "money", a: [ref("request", "budget")], b: [] },
        ] } },
        { id: "clients", type: "table", name: t("Save the contact", "Guardar el contacto"), ...at(2, 0), config: { table: t("Clients", "Clientes"), columns: [
          { key: t("name", "nombre"), value: [ref("request", "name")] }, { key: t("email", "correo"), value: [ref("tidy", "email")] }, { key: t("budget", "monto"), value: [ref("tidy", "budget")] },
        ] } },
        { id: "large", type: "condition", name: t("Large project?", "¿Proyecto grande?"), ...at(3, 0), config: { match: "all", rules: [{ left: [ref("request", "budget")], op: "gte", right: text("3000") }] } },
        { id: "urgent", type: "notify", name: t("Call today", "Llamar hoy"), ...at(4, 0), config: { title: mix(t("Call ", "Llamar a "), ref("request", "name"), t(" today", " hoy")), message: mix(t("Budget: ", "Presupuesto: "), ref("tidy", "budget")) } },
        { id: "queue", type: "notify", name: t("Add to the queue", "Pasar a la cola"), ...at(4, 1), config: { title: mix(t("Request from ", "Solicitud de "), ref("request", "name")), message: mix(ref("tidy", "email")) } },
      ];
      return { key, name: t("Client request", "Solicitud de cliente"), chaos: null, graph: { nodes, edges: [
        edge("request", "tidy"), edge("tidy", "clients"), edge("clients", "large"), edge("large", "urgent", "yes"), edge("large", "queue", "no"),
      ] } };
    }
    case "stock": {
      const nodes: FlowNode[] = [
        { id: "sale", type: "webhook", name: t("Sale recorded", "Venta registrada"), ...at(0, 0), config: { signed: false, fields: [field("sku", t("Product code", "Código"), "text", "CAFE-250"), field("sold", t("Units sold", "Unidades vendidas"), "number", "3")] } },
        { id: "check", type: "http", name: t("Check the stock", "Consultar existencias"), ...at(1, 0), config: { destination: "demo", method: "GET", path: mix("/stock?sku=", ref("sale", "sku")), body: [] } },
        { id: "low", type: "condition", name: t("Fewer than 10?", "¿Quedan menos de 10?"), ...at(2, 0), config: { match: "all", rules: [{ left: [ref("check", "stock")], op: "lt", right: text("10") }] } },
        { id: "reorder", type: "table", name: t("Reorder list", "Lista de compra"), ...at(3, 0), config: { table: t("To buy", "Por comprar"), columns: [
          { key: t("code", "codigo"), value: [ref("sale", "sku")] }, { key: t("left", "quedan"), value: [ref("check", "stock")] }, { key: t("supplier", "proveedor"), value: [ref("check", "supplier")] },
        ] } },
        { id: "alert", type: "notify", name: t("Warn purchasing", "Avisar a compras"), ...at(4, 0), config: { title: mix(t("Running low: ", "Se agota: "), ref("sale", "sku")), message: mix(ref("check", "stock"), t(" left. Order from ", " en bodega. Pedir a "), ref("check", "supplier")) } },
      ];
      return { key, name: t("Stock alert", "Alerta de inventario"), chaos: { node: "check", fails: 1 }, graph: { nodes, edges: [
        edge("sale", "check"), edge("check", "low"), edge("low", "reorder", "yes"), edge("reorder", "alert"),
      ] } };
    }
    case "report": {
      const nodes: FlowNode[] = [
        { id: "daily", type: "schedule", name: t("Daily start", "Inicio diario"), ...at(0, 0), config: { every: "daily" } },
        { id: "sales", type: "http", name: t("Get the sales", "Traer las ventas"), ...at(1, 0), config: { destination: "demo", method: "GET", path: text("/sales"), body: [] } },
        { id: "math", type: "transform", name: t("Average order", "Venta promedio"), ...at(2, 0), config: { outputs: [
          { key: t("average", "promedio"), op: "divide", a: [ref("sales", "total")], b: [ref("sales", "orders")] }, { key: "total", op: "money", a: [ref("sales", "total")], b: [] },
        ] } },
        { id: "pdf", type: "pdf", name: t("Report in PDF", "Reporte en PDF"), ...at(3, 0), config: {
          heading: text(t("Daily report", "Reporte diario")), to: text(t("Management", "Gerencia")), concept: mix(ref("sales", "orders"), t(" orders", " pedidos")), amount: [ref("sales", "total")],
          note: mix(t("Best seller: ", "Más vendido: "), ref("sales", "best_seller")) } },
        { id: "send", type: "notify", name: t("Send to managers", "Enviar a gerencia"), ...at(4, 0), config: { title: mix(t("Sales of ", "Ventas del "), ref("daily", "date")), message: mix(ref("math", "total"), t(" in ", " en "), ref("sales", "orders"), t(" orders", " pedidos")) } },
      ];
      return { key, name: t("Daily report", "Reporte diario"), chaos: null, graph: { nodes, edges: [
        edge("daily", "sales"), edge("sales", "math"), edge("math", "pdf"), edge("pdf", "send"),
      ] } };
    }
  }
}
