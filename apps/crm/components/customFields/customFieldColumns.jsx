'use client';

import { TableCellText, Select } from '@webfudge/ui';
import { formatCustomFieldValue } from '../../lib/api/customFieldService';

/**
 * Table columns for custom fields marked "Show in list" (ticket G1).
 * @param {object[]} fields custom field definitions
 * @param {object[]} [users] team members, to show names for "Team member" fields
 */
export function customFieldColumns(fields, users = []) {
  return (fields || [])
    .filter((f) => f.showInTable)
    .map((f) => ({
      key: `cf_${f.key}`,
      label: String(f.label).toUpperCase(),
      render: (_, row) => (
        <TableCellText value={formatCustomFieldValue(f, row?.customFields?.[f.key], users)} maxWidthClass="max-w-[200px]" />
      ),
    }));
}

/**
 * Filter controls for one custom field (used in list filter modals).
 * @param {{ fields: object[], fieldKey: string, value: string, onChange: (next: { key: string, value: string }) => void }} props
 */
export function CustomFieldFilter({ fields, fieldKey, value, onChange }) {
  const usable = (fields || []).filter((f) => f.type !== 'user');
  if (!usable.length) return null;
  const field = usable.find((f) => f.key === fieldKey);
  const cls =
 'w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20';
  return (
    <div className="space-y-1.5 sm:col-span-2">
      <span className="text-sm font-medium text-ink-2">Custom field</span>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Select value={fieldKey} onChange={(v) => onChange({ key: v, value: '' })} options={[...(usable).map((f) => ({ value: f.key, label: f.label }))]} placeholder='Any custom field' aria-label="Custom field" />
        {field ? (
          field.type === 'select' || field.type === 'multiselect' ? (
            <Select value={value} onChange={(v) => onChange({ key: fieldKey, value: v })} options={[...((field.options || [])).map((o) => ({ value: o, label: o }))]} placeholder='Select value' aria-label={`${field.label} value`} />
          ) : field.type === 'checkbox' ? (
            <Select value={value} onChange={(v) => onChange({ key: fieldKey, value: v })} options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} placeholder='Select value' aria-label={`${field.label} value`} />
          ) : (
            <input
              aria-label={`${field.label} value`}
              type={field.type === 'date' ? 'date' : field.type === 'number' || field.type === 'currency' ? 'number' : 'text'}
              className={cls}
              value={value}
              placeholder={['text', 'phone', 'url'].includes(field.type) ? 'Contains…' : 'Equals…'}
              onChange={(e) => onChange({ key: fieldKey, value: e.target.value })}
            />
          )
        ) : null}
      </div>
    </div>
  );
}
