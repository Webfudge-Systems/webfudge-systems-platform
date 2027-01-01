'use client'

import { Suspense, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowUpRight, FilePlus2, Pencil, Plus, Trash2, UserCheck, Users } from 'lucide-react'
import { Badge, Button, ConfirmModal, CustomerModal, EmptyState, Fact, KPICard, KPICardsRowSkeleton, ListTable, Modal, Select, billingDate, dueNote } from '@webfudge/ui'
import { ratioPercent } from '@webfudge/utils'
import { DataTable, FilterModal, MoneyCell, NameCell, Notice, Page, RowMenu, StatusBadge, TextCell, useSaid } from '../../components/shared'
import { invoicesApi } from '../../lib/api'
import { billingService } from '../../lib/billing'
import { isLate, isLive, isOpen, mainCurrency, moneyOf, shortMoney, statusOf, sumOf } from '../../lib/format'
import { useApi } from '../../lib/useApi'

const nameOf = (c) => c?.company || c?.name || 'No name'
const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`
const NO_FILTER = { owes: '', invoices: '', gstin: '' }
const OWES = { some: (c) => c.invoices.some(isOpen), late: (c) => c.invoices.some(isLate), none: (c) => !c.invoices.some(isOpen) }
const OWES_OPTIONS = [{ value: 'some', label: 'Has something to pay' }, { value: 'late', label: 'Is overdue' }, { value: 'none', label: 'Has nothing to pay' }]
const INVOICE_OPTIONS = [{ value: 'yes', label: 'With invoices' }, { value: 'no', label: 'Not invoiced yet' }]
const GSTIN_OPTIONS = [{ value: 'yes', label: 'Has a GSTIN' }, { value: 'no', label: 'GSTIN missing' }]
const isYes = (wanted, value) => !wanted || (wanted === 'yes') === Boolean(value)
const lastInvoice = (c) => c.invoices.map((i) => i.invoiceDate).filter(Boolean).sort().pop() || null
const owedBy = (c) => sumOf(c.invoices.filter(isOpen), (i) => i.balanceDue)
const billedTo = (c) => sumOf(c.invoices.filter(isLive), (i) => i.total)

/** Money counts every invoice, also one typed in for somebody who is not saved here, so it matches Payments. */
function Kpis({ customers, invoices, grow, onPick }) {
  const clients = customers.filter((c) => c.isClient).length
  const live = invoices.filter(isLive)
  const main = mainCurrency(live)
  const inMain = (i) => (i.currency || 'INR') === main
  const owing = customers.filter(OWES.some)
  const late = customers.filter(OWES.late)
  const billed = moneyOf(live, (i) => i.total)
  const due = moneyOf(invoices.filter(isOpen), (i) => i.balanceDue)
  const overdue = moneyOf(invoices.filter(isLate), (i) => i.balanceDue)
  const total = sumOf(live.filter(inMain), (i) => i.total)
  const left = sumOf(invoices.filter((i) => isOpen(i) && inMain(i)), (i) => i.balanceDue)
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KPICard title="Customers" value={customers.length} subtitle={grow ? many(clients, 'client') : `${customers.filter((c) => c.invoices.length).length} with invoices`} progress={ratioPercent(grow ? clients : customers.filter((c) => c.invoices.length).length, customers.length)} onClick={() => onPick('')} />
      <KPICard title="Billed in total" value={billed} valueTitle={billed} subtitle={live.length ? `${ratioPercent(total - left, total) ?? 0}% is paid` : 'Nothing billed yet'} progress={ratioPercent(total - left, total) ?? 0} />
      <KPICard title="Still to be paid" value={due} valueTitle={due} subtitle={owing.length ? `By ${many(owing.length, 'customer')}` : 'Everything is paid'} progress={ratioPercent(owing.length, customers.length)} onClick={() => onPick('some')} />
      <KPICard title="Overdue" value={overdue} valueTitle={overdue} subtitle={late.length ? many(late.length, 'customer') : 'Nobody is late'} progress={ratioPercent(late.length, customers.length)} onClick={() => onPick('late')} />
    </div>
  )
}

/** One customer at a glance: how to reach them, what they owe, their invoices. */
function CustomerDetails({ customer, isOpen: shown, onClose, onEdit, onInvoice }) {
  const router = useRouter()
  const c = customer
  const late = c.invoices.filter(isLate)
  return (
    <Modal isOpen={shown} onClose={onClose} title={nameOf(c)} subtitle={[c.company && c.name !== c.company && c.name, c.email, c.phone].filter(Boolean).join(' · ') || 'No contact details yet'} size="lg">
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 rounded-ctl bg-canvas p-4 sm:grid-cols-3">
          <Fact label="To pay" value={moneyOf(c.invoices.filter(isOpen), (i) => i.balanceDue, (i) => i.currency)} tone={late.length ? 'bad' : undefined} />
          <Fact label="Billed in total" value={moneyOf(c.invoices.filter(isLive), (i) => i.total)} />
          <Fact label="Days to pay" value={String(c.paymentTermsDays ?? 15)} />
          {c.gstin ? <Fact label="GSTIN" value={c.gstin} /> : null}
          {c.billingAddress ? <div className="col-span-2"><p className="text-xs text-ink-2">Billing address</p><p className="mt-1 whitespace-pre-line text-sm text-ink">{c.billingAddress}</p></div> : null}
        </div>
        <section>
          <h3 className="text-[15px] font-semibold text-ink">Invoices</h3>
          {c.invoices.length ? (
            <ul className="fudge-rows mt-2 max-h-72 divide-y divide-line overflow-y-auto">
              {c.invoices.map((i, n) => (
                <li key={i.id} style={{ '--i': Math.min(n, 8) }} className="flex items-center gap-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink">{i.invoiceNumber}</p>
                    <p className="text-xs text-ink-2">{[billingDate(i.invoiceDate), isOpen(i) && dueNote(i)].filter(Boolean).join(' · ')}</p>
                  </div>
                  <StatusBadge status={statusOf(i)} />
                  <MoneyCell>{shortMoney(i.total, i.currency)}</MoneyCell>
                  <Button variant="ghost" size="sm" rounded="pill" aria-label={`Open ${i.invoiceNumber}`} onClick={() => router.push(`/invoices/${i.id}`)}>Open</Button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-ink-2">No invoices for this customer yet.</p>}
        </section>
      </div>
      <Modal.Footer>
        <Button variant="secondary" rounded="pill" onClick={onEdit}>Edit</Button>
        <Button rounded="pill" onClick={onInvoice}>New invoice</Button>
      </Modal.Footer>
    </Modal>
  )
}

function Customers() {
  const router = useRouter()
  const params = useSearchParams()
  const { data, error, loading, reload } = useApi(async () => {
    const [people, invoices] = await Promise.all([billingService.customers(), invoicesApi.all()])
    return { ...people, invoices }
  }, [])
  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(NO_FILTER)
  const [filtering, setFiltering] = useState(false)
  const [dialog, setDialog] = useState(() => (params.get('new') ? { kind: 'edit', customer: null } : { kind: null, customer: null }))
  const [note, say] = useSaid()
  const waiting = loading && !data
  const show = (kind, customer = null) => setDialog({ kind, customer })
  const close = () => setDialog((d) => ({ ...d, kind: null }))

  const all = useMemo(() => {
    if (!data) return []
    const by = new Map()
    const put = (key, i) => by.set(key, [...(by.get(key) || []), i])
    for (const i of data.invoices) {
      if (i.customer?.id) put(String(i.customer.id), i)
      else if (i.clientAccount?.id) put(`client-${i.clientAccount.id}`, i)
    }
    // An invoice made in Grow knows the client, one made here the customer; both belong to the same person.
    return data.data.map((c) => ({ ...c, invoices: [...new Set([...(by.get(String(c.id)) || []), ...(c.clientId ? by.get(`client-${c.clientId}`) || [] : [])])] }))
  }, [data])
  const TESTS = { all: () => true, clients: (c) => c.isClient, others: (c) => !c.isClient }
  const q = query.trim().toLowerCase()
  const found = all.filter((c) =>
    (!q || [c.name, c.company, c.email, c.phone, c.gstin].join(' ').toLowerCase().includes(q))
    && (!filter.owes || OWES[filter.owes](c))
    && isYes(filter.invoices, c.invoices.length)
    && isYes(filter.gstin, c.gstin))
  const filtered = Object.values(filter).some(Boolean)
  const clear = () => { setQuery(''); setTab('all'); setFilter(NO_FILTER) }
  const rows = found.filter(TESTS[tab])
  const tabs = data?.grow ? [['all', 'All'], ['clients', 'Clients'], ['others', 'Customers only']] : [['all', 'All']]

  const addAsClient = async (c) => {
    try { await billingService.saveCustomer(c.id, { addAsClient: true }); say(`${nameOf(c)} is now a client in Fudge Grow.`); reload() } catch (e) { say(e) }
  }
  const invoiceFor = (c) => router.push(`/invoices/new?customer=${c.id}`)
  const columns = [
    { key: 'name', label: 'Customer', fixed: true, width: 280, minWidth: 200, sortValue: nameOf, render: (_, c) => <NameCell title={nameOf(c)} subtitle={c.company && c.name !== c.company ? c.name : ''} badge={c.isClient ? <Badge size="sm">Client</Badge> : null} /> },
    { key: 'email', label: 'Email', width: 220, render: (v) => <span className="block truncate text-sm text-ink-2" title={v || undefined}>{v || 'Not added'}</span> },
    { key: 'phone', label: 'Phone', width: 170, hidden: true, render: (v) => <TextCell>{v || 'Not added'}</TextCell> },
    { key: 'invoices', label: 'Invoices', width: 140, sortValue: (c) => c.invoices.length, render: (list) => <MoneyCell strong={false}>{list.length || 'None'}</MoneyCell> },
    { key: 'billed', label: 'Billed', width: 140, sortValue: billedTo, render: (_, c) => <MoneyCell strong={false}>{billedTo(c) ? moneyOf(c.invoices.filter(isLive), (i) => i.total) : 'Nothing'}</MoneyCell> },
    { key: 'owed', label: 'To pay', width: 190, sortValue: owedBy, render: (_, c) => <span className="flex items-center gap-2"><MoneyCell strong={Boolean(owedBy(c))}>{owedBy(c) ? moneyOf(c.invoices.filter(isOpen), (i) => i.balanceDue) : 'Nothing'}</MoneyCell>{OWES.late(c) ? <Badge size="sm" variant="danger">Overdue</Badge> : null}</span> },
    { key: 'last', label: 'Last invoice', width: 150, sortValue: lastInvoice, render: (_, c) => <TextCell>{lastInvoice(c) ? billingDate(lastInvoice(c)) : 'None'}</TextCell> },
    { key: 'gstin', label: 'GSTIN', width: 180, hidden: true, render: (v) => <TextCell>{v || 'Not added'}</TextCell> },
    { key: 'paymentTermsDays', label: 'Days to pay', width: 130, hidden: true, sortValue: (c) => c.paymentTermsDays ?? 15, render: (v) => <MoneyCell strong={false}>{v ?? 15}</MoneyCell> },
    { key: 'billingAddress', label: 'Billing address', width: 240, hidden: true, render: (v) => <span className="block truncate text-sm text-ink-2" title={v || undefined}>{v ? v.replace(/\n/g, ', ') : 'Not added'}</span> },
    { key: 'createdAt', label: 'Added on', width: 140, hidden: true, render: (v) => <TextCell>{v ? billingDate(v) : 'Not known'}</TextCell> },
    {
      key: 'actions', label: '', width: 90,
      render: (_, c) => (
        <RowMenu
          label={`More for ${nameOf(c)}`}
          items={[
            { label: 'Open', icon: ArrowUpRight, onClick: () => show('details', c) },
            { label: 'New invoice', icon: FilePlus2, onClick: () => invoiceFor(c) },
            { label: 'Edit', icon: Pencil, onClick: () => show('edit', c) },
            data?.grow && !c.isClient && { label: 'Add as a client', icon: UserCheck, onClick: () => addAsClient(c) },
            !c.isClient && { label: 'Delete', icon: Trash2, danger: true, onClick: () => show('delete', c) },
          ]}
        />
      ),
    },
  ]
  const add = <Button rounded="pill" onClick={() => show('edit')}><Plus className="mr-1.5 h-4 w-4" aria-hidden />New customer</Button>

  return (
    <Page
      title="Customers"
      subtitle={data?.grow ? 'Everyone you bill, together with your clients from Fudge Grow.' : 'Everyone you bill, and what they still owe.'}
      breadcrumb={[{ label: 'Customers', href: '/customers' }]}
      actions={add}
    >
      <Notice error={error} />
      {waiting ? <KPICardsRowSkeleton count={4} /> : all.length ? <Kpis customers={all} invoices={data.invoices} grow={data.grow} onPick={(owes) => { clear(); setFilter({ ...NO_FILTER, owes }) }} /> : null}
      <ListTable
        id="invoice.customers"
        columns={columns}
        rows={rows}
        loading={waiting}
        onRowClick={(c) => show('details', c)}
        toolbar={waiting || all.length ? {
          tabs: tabs.map(([key, label]) => ({ key, label, badge: waiting ? '' : String(found.filter(TESTS[key]).length) })),
          activeTab: tab, onTabChange: setTab,
          showSearch: true, searchQuery: query, onSearchChange: setQuery, searchPlaceholder: 'Search customers',
          showFilter: true, onFilterClick: () => setFiltering(true),
          actions: filtered ? <Button variant="muted" size="sm" rounded="pill" onClick={() => setFilter(NO_FILTER)}>Clear filter</Button> : null,
        } : null}
        empty={all.length
          ? <EmptyState icon={Users} title="No customers here" description="Nothing matches this tab, search and filter together." action={<Button variant="secondary" rounded="pill" onClick={clear}>Show all</Button>} />
          : <EmptyState icon={Users} title="No customers yet" description="Save who you bill once, then pick them from a list on every invoice." action={<Button variant="secondary" rounded="pill" onClick={() => show('edit')}>Add a customer</Button>} />}
      />
      {note}
      <FilterModal isOpen={filtering} onClose={() => setFiltering(false)} title="Filter customers" value={filter} none={NO_FILTER} onApply={setFilter}>
        {(f, set) => (
          <>
            <Select label="Money" value={f.owes} onChange={(owes) => set({ owes })} options={OWES_OPTIONS} placeholder="Anyone" allowEmpty menuPortal />
            <Select label="Invoices" value={f.invoices} onChange={(invoices) => set({ invoices })} options={INVOICE_OPTIONS} placeholder="With or without" allowEmpty menuPortal />
            <Select label="GSTIN" value={f.gstin} onChange={(gstin) => set({ gstin })} options={GSTIN_OPTIONS} placeholder="Added or missing" allowEmpty menuPortal />
          </>
        )}
      </FilterModal>
      {dialog.customer ? (
        <>
          <CustomerDetails customer={dialog.customer} isOpen={dialog.kind === 'details'} onClose={close} onEdit={() => show('edit', dialog.customer)} onInvoice={() => invoiceFor(dialog.customer)} />
          <ConfirmModal
            isOpen={dialog.kind === 'delete'} onClose={close} title={`Delete ${nameOf(dialog.customer)}?`} text="Invoices you already made keep their details." yes="Delete customer" no="Keep"
            onYes={async () => { try { await billingService.removeCustomer(dialog.customer.id); say(`${nameOf(dialog.customer)} deleted.`); reload() } catch (e) { say(e) } }}
          />
        </>
      ) : null}
      <CustomerModal isOpen={dialog.kind === 'edit'} onClose={close} customer={dialog.customer} grow={Boolean(data?.grow)} save={billingService.saveCustomer} onSaved={(c) => { say(`${nameOf(c)} saved.`); reload() }} />
    </Page>
  )
}

export default function CustomersPage() {
  return <Suspense fallback={<Page title="Customers"><DataTable columns={Array(5)} loading /></Page>}><Customers /></Suspense>
}
