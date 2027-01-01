/**
 * Everything the billing pages ask the server for. Each app passes its own signed-in `request(path, { method, body })`,
 * which answers with the JSON the API sent.
 */
export function createBillingService(request) {
  const get = (path) => request(path, { method: 'GET' })
  const post = (path, body = {}) => request(path, { method: 'POST', body })
  const put = (path, body) => request(path, { method: 'PUT', body })
  const del = (path) => request(path, { method: 'DELETE' })
  const soft = (p, fallback) => p.catch(() => fallback)
  return {
    invoice: (id) => get(`/invoices/${id}?populate[0]=customer&populate[1]=clientAccount`).then((r) => r.data),
    createInvoice: (body) => post('/invoices', body).then((r) => r.data),
    updateInvoice: (id, body) => put(`/invoices/${id}`, body).then((r) => r.data),
    removeInvoice: (id) => del(`/invoices/${id}`),
    duplicateInvoice: (id) => post(`/invoices/${id}/duplicate`).then((r) => r.data),
    sendInvoice: (id, body) => post(`/invoices/${id}/send`, body),
    payments: (id) => soft(get(`/invoice-payments?filters[invoice]=${id}&sort=paidOn:desc&pagination[pageSize]=200`).then((r) => r.data || []), []),
    addPayment: (id, body) => post(`/invoices/${id}/payments`, body).then((r) => r.data),
    removePayment: (id, paymentId) => del(`/invoices/${id}/payments/${paymentId}`),
    /** The customer's other invoices, for the details page. */
    customerInvoices: ({ customer, clientAccount }) => {
      const by = customer ? `filters[customer]=${customer}` : clientAccount ? `filters[clientAccount]=${clientAccount}` : ''
      return by ? soft(get(`/invoices?${by}&sort=invoiceDate:desc&pagination[pageSize]=100`).then((r) => r.data || []), []) : Promise.resolve([])
    },
    /** { data, grow, invoice }: customers, and Grow's clients when the organization has Grow. */
    customers: () => get('/invoice-customers').then((r) => ({ data: r.data || [], grow: Boolean(r.meta?.apps?.grow), invoice: Boolean(r.meta?.apps?.invoice) })),
    saveCustomer: (id, body) => (id ? put(`/invoice-customers/${id}`, body) : post('/invoice-customers', body)).then((r) => r.data),
    removeCustomer: (id) => del(`/invoice-customers/${id}`),
    products: () => get('/crm-products?active=true').then((r) => r.data || []),
    /** { data, canEdit, apps } */
    settings: () => soft(get('/invoice-settings/me').then((r) => ({ data: r.data || {}, canEdit: Boolean(r.meta?.canEdit), apps: r.meta?.apps || {} })), { data: {}, canEdit: false, apps: {} }),
    saveSettings: (body) => put('/invoice-settings/me', body).then((r) => r.data),
  }
}
