'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Input,
  Select,
  Textarea,
  Badge,
  Modal,
  FormSectionCard,
  SegmentedControl,
  useIndustrySelectOptions,
  buildUserSelectOptions,
  LEAD_STATUS_OPTIONS,
  Spinner,
} from '@webfudge/ui';
import CRMPageHeader from '../../../../components/CRMPageHeader';
import leadCompanyService from '../../../../lib/api/leadCompanyService';
import contactService from '../../../../lib/api/contactService';
import strapiClient from '../../../../lib/strapiClient';
import assignmentService from '../../../../lib/api/assignmentService';
import { useLeadSourceOptions } from '../../../../lib/leadSources';
import { useAuth } from '@webfudge/auth';
import {
  Building2,
  User,
  Mail,
  Phone,
  Globe,
  MapPin,
  Users,
  IndianRupee,
  Calendar,
  Plus,
  Trash2,
  Save,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Layers,
  Linkedin,
} from 'lucide-react';
import { companyTypes } from '@webfudge/utils';
import { fetchStoredIndustriesForCrm } from '../../../../lib/industryOptionsLoader';
import DuplicateWarning from '../../../../components/DuplicateWarning';
import GstinAutofill from '../../../../components/GstinAutofill'; // G25

export default function AddLeadCompanyPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { options: industrySelectOptions, onIndustrySaved } = useIndustrySelectOptions({
    fetchStoredIndustries: fetchStoredIndustriesForCrm,
  });
  // Quick mode is a view over the same form: hidden fields stay mounted, keep their values and never block submit.
  const [mode, setMode] = useState('detailed');
  const quick = mode === 'quick';
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('crm:lead-form-mode');
      if (saved === 'quick' || saved === 'detailed') setMode(saved);
    } catch (_) { /* storage unavailable */ }
  }, []);
  const changeMode = (next) => {
    setMode(next);
    try { window.localStorage.setItem('crm:lead-form-mode', next); } catch (_) { /* ignore */ }
  };
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autoAssign, setAutoAssign] = useState(false);
  const [errors, setErrors] = useState({});
  const [showSuccess, setShowSuccess] = useState(false);
  const [showValidationModal, setShowValidationModal] = useState(false);

  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [companyData, setCompanyData] = useState({
    companyName: '',
    industry: '',
    type: '',
    website: '',
    gstin: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    country: '',
    zipCode: '',
    employees: '',
    founded: '',
    description: '',
    linkedIn: '',
    twitter: '',
    leadSource: 'WEBSITE',
    status: 'NEW',
    dealValue: '',
    notes: '',
    nextConnectDate: '',
    assignedTo: '',
  });

  const [contacts, setContacts] = useState([
    {
      id: 1,
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      jobTitle: '',
      department: '',
      linkedinUrl: '',
      role: 'PRIMARY_CONTACT',
      isPrimary: true,
    },
  ]);

  // GF4: org-configured lead sources (Settings → Industries & lead sources)
  const leadSourceOptions = useLeadSourceOptions();

  const statusOptions = LEAD_STATUS_OPTIONS.filter(
    (opt) => opt.value !== 'CONVERTED'
  );

  const contactRoleOptions = [
    { value: 'PRIMARY_CONTACT', label: 'Primary contact' },
    { value: 'DECISION_MAKER', label: 'Decision Maker' },
    { value: 'INFLUENCER', label: 'Influencer' },
    { value: 'CONTACT', label: 'Contact' },
    { value: 'GATEKEEPER', label: 'Gatekeeper' },
  ];

  const userSelectOptions = useMemo(
    () => buildUserSelectOptions(users),
    [users]
  );

  const employeeSizeOptions = [
    { value: 'SIZE_1_10', label: '1-10 employees' },
    { value: 'SIZE_11_50', label: '11-50 employees' },
    { value: 'SIZE_51_200', label: '51-200 employees' },
    { value: 'SIZE_201_500', label: '201-500 employees' },
    { value: 'SIZE_501_1000', label: '501-1000 employees' },
    { value: 'SIZE_1000_PLUS', label: '1000+ employees' },
  ];

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoadingUsers(true);
      let allUsers = [];
      let page = 1;
      let hasMore = true;
      const pageSize = 100;

      while (hasMore) {
        const queryParams = {
 'pagination[page]': page,
 'pagination[pageSize]': pageSize,
          populate: 'primaryRole,userRoles',
        };
        const response = await strapiClient.getOrganizationUsers(queryParams);
        const usersData = response?.data ?? response ?? [];

        const arr = Array.isArray(usersData) ? usersData : [];
        const extracted = arr.map((u) =>
          u.attributes
            ? { id: u.id, documentId: u.id, ...u.attributes }
            : u
        );
        allUsers = [...allUsers, ...extracted];

        const pageCount = response?.meta?.pagination?.pageCount ?? 1;
        hasMore = page < pageCount && arr.length === pageSize;
        page += 1;
      }

      setUsers(allUsers);

      // G5: with active assignment rules, leave the owner empty so the rules pick one.
      const autoAssign = await assignmentService.hasActiveRules();
      if (autoAssign) setAutoAssign(true);
      if (!autoAssign && user?.email && allUsers.length > 0) {
        const currentUser = allUsers.find((u) => u.email === user.email);
        if (currentUser) {
          setCompanyData((prev) => ({
            ...prev,
            assignedTo: String(currentUser.id),
          }));
        }
      }
    } catch (err) {
      console.error('Error fetching users:', err);
      setUsers([]);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleCompanyChange = (field, value) => {
    setCompanyData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  const handleContactChange = (contactId, field, value) => {
    setContacts((prev) =>
      prev.map((c) => (c.id === contactId ? { ...c, [field]: value } : c))
    );
    const errorKey = `contact_${contactId}_${field}`;
    if (errors[errorKey]) {
      setErrors((prev) => ({ ...prev, [errorKey]: null }));
    }
  };

  const addContact = () => {
    const newId = Math.max(...contacts.map((c) => c.id), 0) + 1;
    setContacts((prev) => [
      ...prev,
      {
        id: newId,
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        jobTitle: '',
        department: '',
        linkedinUrl: '',
        role: 'CONTACT',
        isPrimary: false,
      },
    ]);
  };

  const removeContact = (contactId) => {
    if (contacts.length > 1) {
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
    }
  };

  const setPrimaryContact = (contactId) => {
    setContacts((prev) =>
      prev.map((c) => ({ ...c, isPrimary: c.id === contactId }))
    );
  };

  const validateForm = () => {
    const newErrors = {};
    if (!companyData.companyName.trim()) {
      newErrors.companyName = 'Company name is required';
    }
    if (!companyData.industry) {
      newErrors.industry = 'Industry is required';
    }
    if (companyData.email.trim() && !/\S+@\S+\.\S+/.test(companyData.email)) {
      newErrors.email = 'Please enter a valid email address';
    }
    contacts.forEach((contact) => {
      if (!contact.firstName.trim()) {
        newErrors[`contact_${contact.id}_firstName`] = 'First name is required';
      }
      if (!contact.lastName.trim()) {
        newErrors[`contact_${contact.id}_lastName`] = 'Last name is required';
      }
      if (contact.email.trim() && !/\S+@\S+\.\S+/.test(contact.email)) {
        newErrors[`contact_${contact.id}_email`] = 'Please enter a valid email';
      }
    });
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) {
      setShowValidationModal(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setIsSubmitting(true);
    try {
      const leadCompanyPayload = {
        companyName: companyData.companyName.trim(),
        industry: companyData.industry,
        status: companyData.status,
        source: companyData.leadSource,
        segment: 'WARM',
        score: Math.floor(Math.random() * 100) + 1,
        healthScore: Math.floor(Math.random() * 100) + 1,
        dealValue: companyData.dealValue ? parseFloat(companyData.dealValue) : 0,
      };
      if (companyData.type) leadCompanyPayload.type = companyData.type;
      if (companyData.website?.trim()) leadCompanyPayload.website = companyData.website.trim();
      if (companyData.gstin?.trim()) leadCompanyPayload.gstin = companyData.gstin.trim().toUpperCase();
      if (companyData.phone?.trim()) leadCompanyPayload.phone = companyData.phone.trim();
      if (companyData.email?.trim()) leadCompanyPayload.email = companyData.email.trim();
      if (companyData.address?.trim()) leadCompanyPayload.address = companyData.address.trim();
      if (companyData.city?.trim()) leadCompanyPayload.city = companyData.city.trim();
      if (companyData.state?.trim()) leadCompanyPayload.state = companyData.state.trim();
      if (companyData.country?.trim()) leadCompanyPayload.country = companyData.country.trim();
      if (companyData.zipCode?.trim()) leadCompanyPayload.zipCode = companyData.zipCode.trim();
      if (companyData.employees) leadCompanyPayload.employees = companyData.employees;
      if (companyData.founded?.trim()) leadCompanyPayload.founded = companyData.founded.trim();
      if (companyData.description?.trim()) leadCompanyPayload.description = companyData.description.trim();
      if (companyData.linkedIn?.trim()) leadCompanyPayload.linkedIn = companyData.linkedIn.trim();
      if (companyData.twitter?.trim()) leadCompanyPayload.twitter = companyData.twitter.trim();
      if (companyData.notes?.trim()) leadCompanyPayload.notes = companyData.notes.trim();
      if (companyData.nextConnectDate?.trim()) {
        leadCompanyPayload.nextConnectDate = companyData.nextConnectDate.trim();
      }
      if (companyData.assignedTo) {
        leadCompanyPayload.assignedTo = parseInt(companyData.assignedTo, 10);
      }

      const createdCompany = await leadCompanyService.create(leadCompanyPayload);
      onIndustrySaved(leadCompanyPayload.industry);
      const companyId = createdCompany?.id ?? createdCompany?.data?.id;

      if (companyId && contacts.length > 0 && contactService?.create) {
        const validContacts = contacts.filter(
          (c) => c.firstName?.trim() && c.lastName?.trim()
        );
        for (const contact of validContacts) {
          const contactData = {
            firstName: contact.firstName.trim(),
            lastName: contact.lastName.trim(),
            phone: contact.phone?.trim(),
            jobTitle: contact.jobTitle?.trim(),
            department: contact.department?.trim(),
            contactRole: contact.role,
            status: 'ACTIVE',
            source: 'LEAD_COMPANY',
            leadCompany: companyId,
            isPrimaryContact: !!contact.isPrimary,
            companyName: companyData.companyName.trim(),
          };
          if (contact.email?.trim()) {
            contactData.email = contact.email.trim();
          }
          if (contact.linkedinUrl?.trim()) {
            contactData.linkedinUrl = contact.linkedinUrl.trim();
          }
          if (companyData.assignedTo) {
            contactData.assignedTo = parseInt(companyData.assignedTo, 10);
          }
          try {
            await contactService.create(contactData);
          } catch (err) {
            console.error('Error creating contact:', err);
          }
        }
      }

      setShowSuccess(true);
      setTimeout(() => {
        router.push(companyId ? `/sales/lead-companies/${companyId}` : '/sales/lead-companies');
      }, 2000);
    } catch (error) {
      console.error('Error creating lead company:', error);
      const message =
        error?.message || 'Failed to create lead company. Please try again.';
      setErrors({ submit: message });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (showSuccess) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <CheckCircle2 className="w-16 h-16 text-green-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-ink mb-2">Success!</h2>
          <p className="text-ink-2 mb-4">Lead company created successfully</p>
          <Spinner className="h-6 w-6 mx-auto text-accent" />
          <p className="text-sm text-ink-2 mt-2">Redirecting to company details...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Modal
        isOpen={showValidationModal}
        onClose={() => setShowValidationModal(false)}
        title="Validation Error"
        size="md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-full bg-rose-soft flex items-center justify-center flex-shrink-0">
              <AlertCircle className="w-6 h-6 text-rose-ink" />
            </div>
            <div>
              <h4 className="text-lg font-semibold text-ink mb-2">
                Please fill in all required fields
              </h4>
              <p className="text-ink-2 mb-4">
                The following information is required to create a lead company:
              </p>
              <ul className="list-disc list-inside space-y-2 text-ink-2">
                {errors.companyName && <li className="font-medium text-rose-ink">Company Name</li>}
                {errors.industry && <li className="font-medium text-rose-ink">Industry</li>}
                {errors.email && (
                  <li className="font-medium text-rose-ink">Company Email (must be valid)</li>
                )}
                {Object.keys(errors).filter((k) => k.includes('contact_')).length > 0 && (
                  <li className="font-medium text-rose-ink">
                    Contact Information (First Name and Last Name for each contact)
                  </li>
                )}
              </ul>
            </div>
          </div>
          <div className="flex justify-end pt-4 border-t border-line">
            <Button
              onClick={() => setShowValidationModal(false)}
              className="bg-accent hover:bg-accent/90 text-white"
            >
              Got it, I&apos;ll fix these
            </Button>
          </div>
        </div>
      </Modal>

      <div className="p-4 md:p-6 space-y-6">
      <CRMPageHeader
          title="Add New Lead Company"
          subtitle="Create a new lead company with contact information"
        breadcrumb={[
            { label: 'Dashboard', href: '/' },
          { label: 'Sales', href: '/sales' },
            { label: 'Lead Companies', href: '/sales/lead-companies' },
            { label: 'Add New', href: '/sales/lead-companies/new' },
          ]}
          showProfile={true}
          showSearch={false}
          showActions={false}
        />

        <form onSubmit={handleSubmit} className="space-y-6">
          {Object.keys(errors).length > 0 && !errors.submit && (
            <div className="rounded-xl bg-rose-soft border-2 border-rose-soft p-5 shadow-card">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-6 h-6 text-rose-ink flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h4 className="text-rose-ink font-semibold text-lg mb-2">
                    Validation Error - Please fill in all required fields
                  </h4>
                  <p className="text-rose-ink mb-3">
                    The following fields are required or contain invalid information:
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-rose-ink">
                    {errors.companyName && (
                      <li className="font-medium">Company Name is required</li>
                    )}
                    {errors.industry && (
                      <li className="font-medium">Industry is required</li>
                    )}
                    {errors.email && <li className="font-medium">{errors.email}</li>}
                    {Object.keys(errors).filter((k) => k.includes('contact_')).length > 0 && (
                      <li className="font-medium">
                        Contact information: First Name and Last Name for each contact
                      </li>
                    )}
                  </ul>
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <SegmentedControl
              aria-label="Form detail"
              className="bg-white shadow-card"
              value={mode}
              onChange={changeMode}
              options={[
                { value: 'detailed', label: 'Detailed' },
                { value: 'quick', label: 'Quick' },
              ]}
            />
          </div>

          {/* Company Information */}
          <FormSectionCard
            icon={Building2}
            title="Company Information"
            description="Basic information about the lead company"
            cardClassName="rounded-2xl bg-white backdrop-blur-xl border border-white/30 shadow-card p-6"
          >

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <Input
                  label="Company Name *"
                  value={companyData.companyName}
                  onChange={(e) => handleCompanyChange('companyName', e.target.value)}
                  error={errors.companyName}
                  placeholder="Enter company name"
                />
                <div className="mt-2">
                  <DuplicateWarning
                    entity="lead"
                    companyName={companyData.companyName}
                    email={companyData.email}
                    phone={companyData.phone}
                  />
                </div>
              </div>
              <div>
                <Select
                  label="Industry *"
                  value={companyData.industry}
                  onChange={(value) => handleCompanyChange('industry', value)}
                  options={industrySelectOptions}
                  error={errors.industry}
                  placeholder="Select industry"
                  icon={Building2}
                  allowCustom
                  onCustomAdd={onIndustrySaved}
                  searchable
                />
              </div>

              <div className={`${quick ? 'hidden' : ''}`}>
                <Select
                  label="Company Type"
                  value={companyData.type}
                  onChange={(value) => handleCompanyChange('type', value)}
                  options={companyTypes.map((t) => ({ value: t.id, label: t.name }))}
                  placeholder="Select company type"
                  icon={Layers}
                />
              </div>

              <div className={`${quick ? 'hidden' : ''}`}>
                <GstinAutofill
                  value={companyData.gstin}
                  onChange={(v) => handleCompanyChange('gstin', v)}
                  onFill={(f) => setCompanyData((d) => ({ ...d, ...Object.fromEntries(Object.entries(f).filter(([k, v]) => v && ['gstin', 'companyName', 'address', 'city', 'state', 'zipCode'].includes(k))) }))}
                />
              </div>

              <div className={`${quick ? 'hidden' : ''}`}>
                <Input
                  label="Website"
                  type="url"
                  value={companyData.website}
                  onChange={(e) => handleCompanyChange('website', e.target.value)}
                  placeholder="https://company.com"
                  icon={Globe}
                />
              </div>
              <div>
                <Input
                  label="Phone"
                  type="tel"
                  value={companyData.phone}
                  onChange={(e) => handleCompanyChange('phone', e.target.value)}
                  placeholder="+1 (555) 123-4567"
                  icon={Phone}
                />
              </div>
              <div>
                <Input
                  label="Company Email"
                  type="email"
                  value={companyData.email}
                  onChange={(e) => handleCompanyChange('email', e.target.value)}
                  error={errors.email}
                  placeholder="contact@company.com"
                  icon={Mail}
                />
              </div>

              <div className={`lg:col-span-2 ${quick ? 'hidden' : ''}`}>
                <Input
                  label="Address"
                  value={companyData.address}
                  onChange={(e) => handleCompanyChange('address', e.target.value)}
                  placeholder="Street address"
                  icon={MapPin}
                />
              </div>
              <div className={`${quick ? 'hidden' : ''}`}>
                <Input
                  label="City"
                  value={companyData.city}
                  onChange={(e) => handleCompanyChange('city', e.target.value)}
                  placeholder="City"
                />
              </div>
              <div className={`${quick ? 'hidden' : ''}`}>
                <Input
                  label="State/Province"
                  value={companyData.state}
                  onChange={(e) => handleCompanyChange('state', e.target.value)}
                  placeholder="State or Province"
                />
              </div>
              <div className={`${quick ? 'hidden' : ''}`}>
                <Input
                  label="Country"
                  value={companyData.country}
                  onChange={(e) => handleCompanyChange('country', e.target.value)}
                  placeholder="Country"
                />
              </div>
              <div className={`${quick ? 'hidden' : ''}`}>
                <Input
                  label="ZIP/Postal Code"
                  value={companyData.zipCode}
                  onChange={(e) => handleCompanyChange('zipCode', e.target.value)}
                  placeholder="ZIP or Postal Code"
                />
              </div>

              <div className={`${quick ? 'hidden' : ''}`}>
                <Select
                  label="Company Size"
                  value={companyData.employees}
                  onChange={(value) => handleCompanyChange('employees', value)}
                  options={employeeSizeOptions}
                  placeholder="Select company size"
                />
              </div>
              <div className={`${quick ? 'hidden' : ''}`}>
                <Input
                  label="Founded Year"
                  type="number"
                  value={companyData.founded}
                  onChange={(e) => handleCompanyChange('founded', e.target.value)}
                  placeholder="2020"
                  min={1800}
                  max={new Date().getFullYear()}
                />
              </div>
              <div>
                <Input
                  label="Deal Value"
                  type="number"
                  value={companyData.dealValue}
                  onChange={(e) => handleCompanyChange('dealValue', e.target.value)}
                  placeholder="25000"
                  min={0}
                  step="0.01"
                  icon={IndianRupee}
                />
              </div>

              <div className={`${quick ? 'hidden' : ''}`}>
                <Input
                  label="LinkedIn"
                  value={companyData.linkedIn}
                  onChange={(e) => handleCompanyChange('linkedIn', e.target.value)}
                  placeholder="https://linkedin.com/company/..."
                />
              </div>
              <div className={`${quick ? 'hidden' : ''}`}>
                <Input
                  label="Twitter"
                  value={companyData.twitter}
                  onChange={(e) => handleCompanyChange('twitter', e.target.value)}
                  placeholder="https://twitter.com/..."
                />
              </div>
              <div>
                <Select
                  label="Lead Source"
                  value={companyData.leadSource}
                  onChange={(value) => handleCompanyChange('leadSource', value)}
                  options={leadSourceOptions}
                />
              </div>
              <div>
                <Select
                  label="Assigned To"
                  value={companyData.assignedTo}
                  onChange={(value) => handleCompanyChange('assignedTo', value)}
                  options={userSelectOptions}
                  disabled={loadingUsers}
                  placeholder={autoAssign ? 'Auto-assign (rules)' : 'Unassigned'}
                />
              </div>

              <div className={`lg:col-span-3 ${quick ? 'hidden' : ''}`}>
                <Textarea
                  label="Company Description"
                  value={companyData.description}
                  onChange={(e) => handleCompanyChange('description', e.target.value)}
                  placeholder="Brief description of the company and their business..."
                  rows={3}
                />
              </div>
              <div className={`lg:col-span-3 ${quick ? 'hidden' : ''}`}>
                <Textarea
                  label="Notes"
                  value={companyData.notes}
                  onChange={(e) => handleCompanyChange('notes', e.target.value)}
                  placeholder="Additional notes about this lead..."
                  rows={2}
                />
              </div>
            </div>
          </FormSectionCard>

          {/* Contact Information */}
          <FormSectionCard
            icon={Users}
            title="Contact Information"
            description="Add contacts for this lead company"
            cardClassName="rounded-2xl bg-white backdrop-blur-xl border border-white/30 shadow-card p-6"
            headerAction={
              <Button
                type="button"
                onClick={addContact}
                size="sm"
                className="bg-ink hover:bg-ink/90 text-white"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Contact
              </Button>
            }
          >
            <div className="space-y-4">
              {contacts.map((contact, index) => (
                <div
                  key={contact.id}
                  className="relative p-4 rounded-card bg-white backdrop-blur-sm border border-white/30"
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-ink-2" />
                      <span className="font-medium text-ink">Contact {index + 1}</span>
                      {contact.isPrimary && (
                        <Badge variant="success" size="sm">
                          Primary
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {!contact.isPrimary && (
                        <Button
                          type="button"
                          onClick={() => setPrimaryContact(contact.id)}
                          size="sm"
                          variant="outline"
                        >
                          Set as Primary
                        </Button>
                      )}
                      {contacts.length > 1 && (
                        <Button
                          type="button"
                          onClick={() => removeContact(contact.id)}
                          size="sm"
                          variant="outline"
                          className="text-rose-ink hover:text-rose-ink hover:bg-rose-soft"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <Input
                        label="First Name *"
                        value={contact.firstName}
                        onChange={(e) =>
                          handleContactChange(contact.id, 'firstName', e.target.value)
                        }
                        error={errors[`contact_${contact.id}_firstName`]}
                        placeholder="John"
                      />
                    </div>
                    <div>
                      <Input
                        label="Last Name *"
                        value={contact.lastName}
                        onChange={(e) =>
                          handleContactChange(contact.id, 'lastName', e.target.value)
                        }
                        error={errors[`contact_${contact.id}_lastName`]}
                        placeholder="Doe"
                      />
                    </div>
                    <div>
                      <Input
                        label="Email"
                        type="email"
                        value={contact.email}
                        onChange={(e) =>
                          handleContactChange(contact.id, 'email', e.target.value)
                        }
                        error={errors[`contact_${contact.id}_email`]}
                        placeholder="john.doe@company.com"
                        icon={Mail}
                      />
                    </div>
                    <div>
                      <Input
                        label="Phone"
                        type="tel"
                        value={contact.phone}
                        onChange={(e) =>
                          handleContactChange(contact.id, 'phone', e.target.value)
                        }
                        placeholder="+1 (555) 123-4567"
                        icon={Phone}
                      />
                    </div>
                    <div className={`${quick ? 'hidden' : ''}`}>
                      <Input
                        label="Job Title"
                        value={contact.jobTitle}
                        onChange={(e) =>
                          handleContactChange(contact.id, 'jobTitle', e.target.value)
                        }
                        placeholder="CEO, Manager, etc."
                      />
                    </div>
                    <div className={`${quick ? 'hidden' : ''}`}>
                      <Input
                        label="Department"
                        value={contact.department}
                        onChange={(e) =>
                          handleContactChange(contact.id, 'department', e.target.value)
                        }
                        placeholder="Sales, Marketing, IT, etc."
                      />
                    </div>
                    <div className={`${quick ? 'hidden' : ''}`}>
                      <Input
                        label="LinkedIn URL"
                        type="url"
                        value={contact.linkedinUrl}
                        onChange={(e) =>
                          handleContactChange(contact.id, 'linkedinUrl', e.target.value)
                        }
                        placeholder="https://www.linkedin.com/in/..."
                        icon={Linkedin}
                      />
                    </div>
                    <div className={`md:col-span-2 lg:col-span-1 ${quick ? 'hidden' : ''}`}>
                      <Select
                        label="Contact Role"
                        value={contact.role}
                        onChange={(value) => handleContactChange(contact.id, 'role', value)}
                        options={contactRoleOptions}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </FormSectionCard>

          {/* Lead Status */}
          <div className={quick ? 'hidden' : ''}>
          <FormSectionCard
            icon={Calendar}
            title="Lead Status"
            description="Set the initial status for this lead"
            cardClassName="rounded-2xl bg-white backdrop-blur-xl border border-white/30 shadow-card p-6"
          >

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <Select
                  label="Initial Status"
                  value={companyData.status}
                  onChange={(value) => handleCompanyChange('status', value)}
                  options={statusOptions}
                />
              </div>
              <div>
                <Select
                  label="Lead Source"
                  value={companyData.leadSource}
                  onChange={(value) => handleCompanyChange('leadSource', value)}
                  options={leadSourceOptions}
                />
              </div>
              <div>
                <Input
                  label="Next connect date"
                  type="date"
                  value={companyData.nextConnectDate}
                  onChange={(e) => handleCompanyChange('nextConnectDate', e.target.value)}
                  icon={Calendar}
                />
              </div>
            </div>
          </FormSectionCard>
          </div>

          {errors.submit && (
            <div className="rounded-xl bg-rose-soft border border-rose-soft p-4 flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
              <p className="text-rose-ink">{errors.submit}</p>
            </div>
          )}

          <div className="flex items-center justify-between pt-6">
            <Button
              type="button"
              onClick={() => router.back()}
              variant="outline"
              className="flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-accent hover:bg-accent/90 text-white flex items-center gap-2 min-w-[140px]"
            >
              {isSubmitting ? (
                <>
                  <Spinner className="h-4 w-4" />
                  Creating...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  Create Lead Company
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
