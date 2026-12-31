'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Button, FlowField, FlowPanel, InlineNotice, Input, InsertField, SegmentedControl, Select } from '@webfudge/ui';
import { NO_VALUE, OPERATORS, fieldsFor, problemOf, rulesOf, stepOf, unavailable } from '../utils/steps';

const TO = [{ value: 'owner', label: 'The record’s owner' }, { value: 'customer', label: 'The customer' }, { value: 'other', label: 'Someone else' }];
const listOf = (options, look) => (typeof options === 'string' ? look[options] || [] : options || []);

function Rules({ config, onChange, fields, look }) {
  const rules = rulesOf(config);
  const save = (next, match = config.match || 'all') => onChange({ match, rules: next });
  const patch = (i, p) => save(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <div className="space-y-3">
      {rules.length > 1 ? (
        <SegmentedControl aria-label="How the checks combine" value={config.match || 'all'} onChange={(m) => save(rules, m)} options={[{ value: 'all', label: 'All are true' }, { value: 'any', label: 'Any is true' }]} />
      ) : null}
      {rules.map((r, i) => {
        const field = fields.find((f) => f.value === r.field);
        const values = field?.options ? listOf(field.options, look) : null;
        const known = !r.field || field ? fields : [...fields, { value: r.field, label: r.field, group: 'Other' }];
        return (
          <div key={i} className="fudge-fade space-y-2 rounded-ctl bg-canvas p-3">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Select value={r.field || ''} placeholder="Choose what to check" allowEmpty={false} searchable options={known.map((f) => ({ value: f.value, label: f.label }))} onChange={(v) => patch(i, { field: v, value: '' })} />
              </div>
              {rules.length > 1 ? (
                <Button variant="ghost" size="sm" className="h-8 w-8 shrink-0 !p-0" aria-label="Remove check" title="Remove check" onClick={() => save(rules.filter((_, j) => j !== i))}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
            <Select value={r.operator || 'equals'} allowEmpty={false} searchable={false} options={OPERATORS} onChange={(v) => patch(i, { operator: v })} />
            {NO_VALUE.includes(r.operator) ? null : values?.length && ['equals', 'not_equals', undefined].includes(r.operator) ? (
              <Select value={r.value ?? ''} placeholder="Choose" options={values} onChange={(v) => patch(i, { value: v })} />
            ) : (
              <Input aria-label="Value" value={r.value ?? ''} placeholder={r.operator === 'contains_any' ? 'price, quote, demo' : 'Value'} onChange={(e) => patch(i, { value: e.target.value })} />
            )}
          </div>
        );
      })}
      {rules.length < 6 ? (
        <Button variant="ghost" size="sm" onClick={() => save([...rules, { field: '', operator: 'equals', value: '' }])}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add a check
        </Button>
      ) : null}
    </div>
  );
}

function Control({ field, config, set, variables, look }) {
  const value = config[field.key] ?? '';
  const text = { value, onChange: (v) => set({ [field.key]: v }), placeholder: field.placeholder, 'aria-label': field.label, variables: field.vars ? variables : [] };
  switch (field.kind) {
    case 'textarea': return <InsertField multiline rows={field.rows || 4} {...text} />;
    case 'number': return <Input type="number" min={field.min ?? 1} value={value} aria-label={field.label} onChange={(e) => set({ [field.key]: e.target.value === '' ? '' : Number(e.target.value) })} />;
    case 'choice': return <SegmentedControl aria-label={field.label} value={value || field.options[0].value} onChange={(v) => set({ [field.key]: v })} options={field.options} />;
    case 'select': {
      const options = listOf(field.options, look);
      if (!options.length && field.empty) return <p className="rounded-ctl bg-canvas px-3 py-2.5 text-xs text-ink-2">{field.empty}</p>;
      const shown = value !== '' && value !== 'any' && !options.some((o) => String(o.value) === String(value)) ? [...options, { value, label: String(value) }] : options;
      return <Select value={value === 'any' ? '' : value} options={shown} placeholder={field.placeholder} allowEmpty={!field.required && Boolean(field.placeholder)} onChange={(v) => set({ [field.key]: v, ...(field.clears && v !== value ? { [field.clears]: '' } : {}) })} />;
    }
    case 'valueOf': {
      const by = field.by[config.field];
      if (!config.field) return <Input disabled value="" placeholder="Choose what to change first" aria-label={field.label} />;
      if (by === 'number') return <Input type="number" min={0} value={value} aria-label={field.label} onChange={(e) => set({ value: e.target.value })} />;
      if (by === 'days') return <div className="flex items-center gap-2"><Input type="number" min={0} value={value} aria-label="Days from now" onChange={(e) => set({ value: e.target.value })} /><span className="shrink-0 text-sm text-ink-2">days from now</span></div>;
      if (by) return <Select value={value} options={listOf(by, look)} placeholder="Choose" allowEmpty={false} onChange={(v) => set({ value: v })} />;
      return <InsertField {...text} variables={variables} />;
    }
    case 'recipient': {
      const pick = ['owner', 'customer'].includes(value || 'owner') ? value || 'owner' : 'other';
      return (
        <div className="space-y-2">
          <Select value={pick} options={TO} allowEmpty={false} searchable={false} onChange={(v) => set({ to: v === 'other' ? ' ' : v })} />
          {pick === 'other' ? <Input aria-label="Email addresses" value={value.trimStart()} placeholder="name@company.com, another@company.com" onChange={(e) => set({ to: e.target.value || ' ' })} /> : null}
        </div>
      );
    }
    case 'duration':
      return (
        <div className="grid grid-cols-2 gap-2">
          <Input type="number" min={1} value={value} aria-label="How long" onChange={(e) => set({ duration: e.target.value === '' ? '' : Number(e.target.value) })} />
          <Select value={config.unit || 'days'} options={field.units} allowEmpty={false} searchable={false} onChange={(v) => set({ unit: v })} />
        </div>
      );
    case 'rules': return <Rules config={config} onChange={set} fields={variables} look={look} />;
    default: return <InsertField {...text} />;
  }
}

/** Settings of the selected step. Every change lands on the canvas as you type. */
export default function StepSettings({ node, nodes, look, meta, readOnly, onChange, onLabel, onRemove, onClose }) {
  const step = stepOf(node.typeId);
  const config = node.config || {};
  const problem = problemOf(node, nodes);
  const offline = unavailable(step, meta);
  const fields = (step?.fields || []).filter((f) => !f.showIf || f.showIf(config));
  return (
    <FlowPanel
      icon={step?.icon}
      tint={step?.tint}
      title={step?.title || 'Unknown step'}
      subtitle={step?.description}
      onClose={onClose}
      footer={readOnly ? null : (
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={onRemove}><Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete step</Button>
          <Button variant="secondary" size="sm" rounded="pill" onClick={onClose}>Done</Button>
        </div>
      )}
    >
      <fieldset key={node.id} disabled={readOnly} className="fudge-fade space-y-5">
        {offline ? <InlineNotice tone="warning">{offline}</InlineNotice> : null}
        {step && step.type !== 'trigger' ? <Input label="Name" value={node.label || ''} maxLength={120} placeholder={step.title} onChange={(e) => onLabel(e.target.value)} /> : null}
        {fields.map((f) => (
          <FlowField key={f.key} label={f.label} help={f.help}>
            <Control field={f} config={config} set={onChange} variables={fieldsFor(nodes)} look={look} />
          </FlowField>
        ))}
        {step && !fields.length ? <p className="text-sm leading-relaxed text-ink-2">Nothing to set here. {step.type === 'trigger' ? 'The automation starts every time this happens.' : ''}</p> : null}
        {problem ? <InlineNotice tone="warning">{problem}</InlineNotice> : null}
      </fieldset>
    </FlowPanel>
  );
}
