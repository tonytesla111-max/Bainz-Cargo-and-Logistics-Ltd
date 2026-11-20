import { Edit2, Plus, Radio, Send } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertBanner,
  Button,
  FormField,
  Modal,
  PageHeader,
  SectionCard,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateEAT, formatDateTimeEAT, VEHICLE_TYPE_LABELS } from '../lib/format';

interface VehicleRow {
  id: string;
  registrationNo: string;
  type: string;
  capacityTonnes: number;
  make?: string | null;
  model?: string | null;
  year?: number | null;
  insuranceExpiry?: string | null;
  fitnessExpiry?: string | null;
  comesaPermitExpiry?: string | null;
  status: string;
  companyId?: string | null;
  companyName?: string | null;
  gpsImei?: string | null;
  tripCount: number;
}

interface DriverRow {
  id: string;
  name: string;
  phone: string;
  licenseNo: string;
  licenseClass?: string | null;
  licenseExpiry?: string | null;
  nationalIdOrPassport?: string | null;
  district?: string | null;
  country: string;
  emergencyContact?: string | null;
  status: string;
  companyId?: string | null;
  companyName?: string | null;
  assignedTrips: number;
}

interface GpsDeviceRow {
  id: string;
  deviceImei: string;
  provider: string;
  label?: string | null;
  vehicleId?: string | null;
  vehicleReg?: string | null;
  lastPingAt?: string | null;
  lastLat?: number | null;
  lastLng?: number | null;
  lastSpeedKmh?: number | null;
  activeTrackingNumber?: string | null;
  activeCorridor?: string | null;
}

export default function FleetDriversPage() {
  const { canManage } = useAuth();
  const [tab, setTab] = useState<'fleet' | 'drivers' | 'gps'>('fleet');
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [gpsDevices, setGpsDevices] = useState<GpsDeviceRow[]>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [vehModal, setVehModal] = useState(false);
  const [editingVehId, setEditingVehId] = useState<string | null>(null);
  const [drvModal, setDrvModal] = useState(false);
  const [editingDrvId, setEditingDrvId] = useState<string | null>(null);
  const [gpsModal, setGpsModal] = useState(false);
  const [pingModal, setPingModal] = useState<GpsDeviceRow | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [vForm, setVForm] = useState({
    registrationNo: '',
    type: 'TRUCK',
    capacityTonnes: '',
    make: '',
    model: '',
    year: '',
    insuranceExpiry: '',
    fitnessExpiry: '',
    comesaPermitExpiry: '',
    status: 'AVAILABLE',
    companyId: '',
  });

  const [dForm, setDForm] = useState({
    name: '',
    phone: '+256 ',
    licenseNo: '',
    licenseClass: 'CM / CH',
    licenseExpiry: '',
    nationalIdOrPassport: '',
    district: 'Kampala',
    country: 'Uganda',
    emergencyContact: '',
    status: 'AVAILABLE',
    companyId: '',
  });

  const [gForm, setGForm] = useState({
    deviceImei: '',
    provider: 'TELTONIKA',
    label: '',
    vehicleId: '',
  });

  const [pingForm, setPingForm] = useState({
    latitude: '0.3136',
    longitude: '32.5811',
    speedKmh: '58',
  });

  const loadAll = async () => {
    try {
      const [fl, dr, gp, co] = await Promise.all([
        api.get<{ data: VehicleRow[] }>('/fleet'),
        api.get<{ data: DriverRow[] }>('/drivers'),
        api.get<{ data: GpsDeviceRow[] }>('/gps/devices'),
        api.get<{ data: Array<{ id: string; name: string }> }>('/companies'),
      ]);
      setVehicles(fl.data);
      setDrivers(dr.data);
      setGpsDevices(gp.data);
      setCompanies(co.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load fleet and drivers');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openVehicleForm = (v?: VehicleRow) => {
    if (v) {
      setEditingVehId(v.id);
      setVForm({
        registrationNo: v.registrationNo,
        type: v.type,
        capacityTonnes: String(v.capacityTonnes),
        make: v.make || '',
        model: v.model || '',
        year: v.year ? String(v.year) : '',
        insuranceExpiry: v.insuranceExpiry ? v.insuranceExpiry.slice(0, 10) : '',
        fitnessExpiry: v.fitnessExpiry ? v.fitnessExpiry.slice(0, 10) : '',
        comesaPermitExpiry: v.comesaPermitExpiry ? v.comesaPermitExpiry.slice(0, 10) : '',
        status: v.status,
        companyId: v.companyId || '',
      });
    } else {
      setEditingVehId(null);
      setVForm({
        registrationNo: '',
        type: 'TRUCK',
        capacityTonnes: '',
        make: '',
        model: '',
        year: '',
        insuranceExpiry: '',
        fitnessExpiry: '',
        comesaPermitExpiry: '',
        status: 'AVAILABLE',
        companyId: '',
      });
    }
    setVehModal(true);
  };

  const handleSaveVehicle = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        ...vForm,
        capacityTonnes: Number(vForm.capacityTonnes),
        year: vForm.year ? Number(vForm.year) : null,
        insuranceExpiry: vForm.insuranceExpiry || null,
        fitnessExpiry: vForm.fitnessExpiry || null,
        comesaPermitExpiry: vForm.comesaPermitExpiry || null,
        companyId: vForm.companyId || null,
      };
      if (editingVehId) {
        await api.put(`/fleet/${editingVehId}`, payload);
        setFeedback('Vehicle updated.');
      } else {
        await api.post('/fleet', payload);
        setFeedback('Vehicle registered to fleet.');
      }
      setVehModal(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save vehicle');
    } finally {
      setSubmitting(false);
    }
  };

  const openDriverForm = (d?: DriverRow) => {
    if (d) {
      setEditingDrvId(d.id);
      setDForm({
        name: d.name,
        phone: d.phone,
        licenseNo: d.licenseNo,
        licenseClass: d.licenseClass || '',
        licenseExpiry: d.licenseExpiry ? d.licenseExpiry.slice(0, 10) : '',
        nationalIdOrPassport: d.nationalIdOrPassport || '',
        district: d.district || '',
        country: d.country || 'Uganda',
        emergencyContact: d.emergencyContact || '',
        status: d.status,
        companyId: d.companyId || '',
      });
    } else {
      setEditingDrvId(null);
      setDForm({
        name: '',
        phone: '+256 ',
        licenseNo: '',
        licenseClass: 'CM / CH',
        licenseExpiry: '',
        nationalIdOrPassport: '',
        district: 'Kampala',
        country: 'Uganda',
        emergencyContact: '',
        status: 'AVAILABLE',
        companyId: '',
      });
    }
    setDrvModal(true);
  };

  const handleSaveDriver = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        ...dForm,
        licenseExpiry: dForm.licenseExpiry || null,
        companyId: dForm.companyId || null,
      };
      if (editingDrvId) {
        await api.put(`/drivers/${editingDrvId}`, payload);
        setFeedback('Driver profile updated.');
      } else {
        await api.post('/drivers', payload);
        setFeedback('Driver registered.');
      }
      setDrvModal(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save driver');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterGps = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/gps/devices', { ...gForm, vehicleId: gForm.vehicleId || null });
      setGpsModal(false);
      setGForm({ deviceImei: '', provider: 'TELTONIKA', label: '', vehicleId: '' });
      setFeedback('GPS hardware tracker registered.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register GPS device');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePushGpsPing = async (e: FormEvent) => {
    e.preventDefault();
    if (!pingModal) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/gps/ingest', {
        deviceImei: pingModal.deviceImei,
        latitude: Number(pingForm.latitude),
        longitude: Number(pingForm.longitude),
        speedKmh: Number(pingForm.speedKmh || 0),
      });
      setPingModal(null);
      setFeedback(`GPS position ingested for ${pingModal.vehicleReg || pingModal.deviceImei}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GPS ingestion failed');
    } finally {
      setSubmitting(false);
    }
  };

  const isExpiringSoon = (d?: string | null) => {
    if (!d) return false;
    const diff = new Date(d).getTime() - Date.now();
    return diff < 30 * 24 * 60 * 60 * 1000;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fleet, Drivers & GPS Telemetry"
        subtitle="Manage trucks, trailers, Uganda compliance expiries, driver permits, and provider-agnostic GPS devices"
        action={
          canManage() && (
            <Button
              onClick={() =>
                tab === 'fleet' ? openVehicleForm() : tab === 'drivers' ? openDriverForm() : setGpsModal(true)
              }
            >
              <Plus size={15} />
              {tab === 'fleet' ? 'Add Vehicle' : tab === 'drivers' ? 'Add Driver' : 'Register GPS Unit'}
            </Button>
          )
        }
      />

      {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}
      {feedback && <AlertBanner type="success" message={feedback} onClose={() => setFeedback(null)} />}

      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
        {(
          [
            ['fleet', `Fleet Vehicles (${vehicles.length})`],
            ['drivers', `Drivers (${drivers.length})`],
            ['gps', `GPS Integration (${gpsDevices.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-1.5 text-xs font-medium rounded transition-colors ${
              tab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'fleet' && (
        <SectionCard noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Registration #</th>
                  <th className="px-4 py-3">Type &amp; Capacity</th>
                  <th className="px-4 py-3">Owner / Division</th>
                  <th className="px-4 py-3">Insurance / Fitness / COMESA</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-[#0F2942]">{v.registrationNo}</p>
                      <p className="text-xs text-slate-500">
                        {[v.make, v.model, v.year].filter(Boolean).join(' ') || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p>{VEHICLE_TYPE_LABELS[v.type] || v.type}</p>
                      <p className="font-mono text-slate-500">{v.capacityTonnes} tonnes · {v.tripCount} trips</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {v.companyName || 'Internal'}
                      {v.gpsImei && <p className="font-mono text-[11px] text-slate-400">GPS: {v.gpsImei}</p>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs space-y-0.5">
                      <p className={isExpiringSoon(v.insuranceExpiry) ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                        Ins: {formatDateEAT(v.insuranceExpiry)}
                      </p>
                      <p className={isExpiringSoon(v.fitnessExpiry) ? 'text-amber-700 font-semibold' : 'text-slate-500'}>
                        Fit: {formatDateEAT(v.fitnessExpiry)}
                      </p>
                      {v.comesaPermitExpiry && (
                        <p className="text-slate-500">COMESA: {formatDateEAT(v.comesaPermitExpiry)}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText
                        label={v.status.replace(/_/g, ' ')}
                        tone={v.status === 'AVAILABLE' ? 'success' : v.status === 'IN_TRANSIT' ? 'info' : 'warning'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage() && (
                        <button
                          type="button"
                          onClick={() => openVehicleForm(v)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2942] hover:underline"
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'drivers' && (
        <SectionCard noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Driver Name</th>
                  <th className="px-4 py-3">Phone (+256)</th>
                  <th className="px-4 py-3">Driving Permit &amp; Expiry</th>
                  <th className="px-4 py-3">Company / Base</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drivers.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{d.name}</p>
                      <p className="text-xs text-slate-500">{d.assignedTrips} recorded trips</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      <p>{d.phone}</p>
                      {d.emergencyContact && <p className="text-[11px] text-slate-400">ICE: {d.emergencyContact}</p>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      <p className="text-slate-800">
                        {d.licenseNo} {d.licenseClass ? `(${d.licenseClass})` : ''}
                      </p>
                      <p className={isExpiringSoon(d.licenseExpiry) ? 'text-red-700 font-semibold' : 'text-slate-500'}>
                        Exp: {formatDateEAT(d.licenseExpiry)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p>{d.companyName || 'Internal'}</p>
                      <p className="text-[11px] text-slate-400">
                        {[d.district, d.country].filter(Boolean).join(', ')}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusText
                        label={d.status.replace(/_/g, ' ')}
                        tone={d.status === 'AVAILABLE' ? 'success' : d.status === 'ON_TRIP' ? 'info' : 'neutral'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage() && (
                        <button
                          type="button"
                          onClick={() => openDriverForm(d)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2942] hover:underline"
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'gps' && (
        <div className="space-y-6">
          <SectionCard
            title="Provider-Agnostic GPS Ingestion Architecture"
            subtitle="Connect Teltonika, Traccar, Queclink, or custom Ugandan fleet telematics providers via authenticated HTTP webhook"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-slate-500">Webhook Endpoint</p>
                <p className="font-mono font-semibold text-slate-900 mt-1">POST /api/gps/ingest</p>
              </div>
              <div>
                <p className="text-slate-500">Authentication Header</p>
                <p className="font-mono font-semibold text-slate-900 mt-1">X-GPS-Webhook-Secret</p>
              </div>
              <div>
                <p className="text-slate-500">Payload Contract</p>
                <p className="font-mono text-slate-700 mt-1">{`{ deviceImei, latitude, longitude, speedKmh }`}</p>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Registered Vehicle Trackers" noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Device IMEI &amp; Provider</th>
                    <th className="px-4 py-3">Vehicle &amp; Active Trip</th>
                    <th className="px-4 py-3">Last Coordinates</th>
                    <th className="px-4 py-3">Last Ping (EAT)</th>
                    <th className="px-4 py-3 text-right">Telemetry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gpsDevices.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-semibold text-[#0F2942] flex items-center gap-1.5">
                          <Radio size={13} /> {g.deviceImei}
                        </p>
                        <p className="text-xs text-slate-500">
                          {g.provider} {g.label ? `· ${g.label}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-mono font-medium text-slate-900">{g.vehicleReg || 'Unlinked'}</p>
                        {g.activeTrackingNumber && (
                          <p className="text-slate-500">
                            {g.activeTrackingNumber} · {g.activeCorridor}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {g.lastLat != null && g.lastLng != null
                          ? `${Number(g.lastLat).toFixed(4)}, ${Number(g.lastLng).toFixed(4)} (${g.lastSpeedKmh ?? 0} km/h)`
                          : 'Awaiting first ping'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{formatDateTimeEAT(g.lastPingAt)}</td>
                      <td className="px-4 py-3 text-right">
                        {canManage() && (
                          <Button size="sm" variant="secondary" onClick={() => setPingModal(g)}>
                            <Send size={12} /> Push Coordinates
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      )}

      {/* Vehicle Modal */}
      <Modal
        open={vehModal}
        onClose={() => setVehModal(false)}
        title={editingVehId ? 'Edit Fleet Vehicle' : 'Register Fleet Vehicle'}
        wide
      >
        <form onSubmit={handleSaveVehicle} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Uganda / Regional Plate #" required>
              <input
                className="bcl-input font-mono uppercase"
                value={vForm.registrationNo}
                onChange={(e) => setVForm((f) => ({ ...f, registrationNo: e.target.value }))}
                placeholder="UBN 412T"
                required
              />
            </FormField>
            <FormField label="Vehicle Type" required>
              <select
                className="bcl-input"
                value={vForm.type}
                onChange={(e) => setVForm((f) => ({ ...f, type: e.target.value }))}
              >
                {Object.entries(VEHICLE_TYPE_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Payload Capacity (tonnes)" required>
              <input
                type="number"
                step="0.5"
                className="bcl-input font-mono"
                value={vForm.capacityTonnes}
                onChange={(e) => setVForm((f) => ({ ...f, capacityTonnes: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Owner / Partner Company">
              <select
                className="bcl-input"
                value={vForm.companyId}
                onChange={(e) => setVForm((f) => ({ ...f, companyId: e.target.value }))}
              >
                <option value="">Bainz Internal Fleet</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Make">
              <input
                className="bcl-input"
                value={vForm.make}
                onChange={(e) => setVForm((f) => ({ ...f, make: e.target.value }))}
                placeholder="Mercedes-Benz, Isuzu, Scania"
              />
            </FormField>
            <FormField label="Model">
              <input
                className="bcl-input"
                value={vForm.model}
                onChange={(e) => setVForm((f) => ({ ...f, model: e.target.value }))}
              />
            </FormField>
            <FormField label="Insurance Expiry">
              <input
                type="date"
                className="bcl-input font-mono"
                value={vForm.insuranceExpiry}
                onChange={(e) => setVForm((f) => ({ ...f, insuranceExpiry: e.target.value }))}
              />
            </FormField>
            <FormField label="Inspection / Fitness Expiry">
              <input
                type="date"
                className="bcl-input font-mono"
                value={vForm.fitnessExpiry}
                onChange={(e) => setVForm((f) => ({ ...f, fitnessExpiry: e.target.value }))}
              />
            </FormField>
            <FormField label="COMESA Transit Permit Expiry">
              <input
                type="date"
                className="bcl-input font-mono"
                value={vForm.comesaPermitExpiry}
                onChange={(e) => setVForm((f) => ({ ...f, comesaPermitExpiry: e.target.value }))}
              />
            </FormField>
            <FormField label="Operational Status">
              <select
                className="bcl-input"
                value={vForm.status}
                onChange={(e) => setVForm((f) => ({ ...f, status: e.target.value }))}
              >
                <option value="AVAILABLE">Available</option>
                <option value="IN_TRANSIT">In Transit</option>
                <option value="MAINTENANCE">Maintenance</option>
                <option value="OUT_OF_SERVICE">Out of Service</option>
              </select>
            </FormField>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setVehModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Vehicle'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Driver Modal */}
      <Modal
        open={drvModal}
        onClose={() => setDrvModal(false)}
        title={editingDrvId ? 'Edit Driver Profile' : 'Register Driver'}
        wide
      >
        <form onSubmit={handleSaveDriver} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Full Name" required>
              <input
                className="bcl-input"
                value={dForm.name}
                onChange={(e) => setDForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Telephone (+256)" required>
              <input
                className="bcl-input font-mono"
                value={dForm.phone}
                onChange={(e) => setDForm((f) => ({ ...f, phone: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Driving Permit Number" required>
              <input
                className="bcl-input font-mono"
                value={dForm.licenseNo}
                onChange={(e) => setDForm((f) => ({ ...f, licenseNo: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Permit Class">
              <input
                className="bcl-input"
                value={dForm.licenseClass}
                onChange={(e) => setDForm((f) => ({ ...f, licenseClass: e.target.value }))}
                placeholder="CM / CH / CE"
              />
            </FormField>
            <FormField label="Permit Expiry Date">
              <input
                type="date"
                className="bcl-input font-mono"
                value={dForm.licenseExpiry}
                onChange={(e) => setDForm((f) => ({ ...f, licenseExpiry: e.target.value }))}
              />
            </FormField>
            <FormField label="National ID / Passport (Cross-border)">
              <input
                className="bcl-input font-mono"
                value={dForm.nationalIdOrPassport}
                onChange={(e) => setDForm((f) => ({ ...f, nationalIdOrPassport: e.target.value }))}
              />
            </FormField>
            <FormField label="District / Base">
              <input
                className="bcl-input"
                value={dForm.district}
                onChange={(e) => setDForm((f) => ({ ...f, district: e.target.value }))}
              />
            </FormField>
            <FormField label="Emergency Contact">
              <input
                className="bcl-input font-mono"
                value={dForm.emergencyContact}
                onChange={(e) => setDForm((f) => ({ ...f, emergencyContact: e.target.value }))}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setDrvModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Driver'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Register GPS Device Modal */}
      <Modal open={gpsModal} onClose={() => setGpsModal(false)} title="Register GPS Hardware Tracker">
        <form onSubmit={handleRegisterGps} className="space-y-4">
          <FormField label="Device IMEI / Serial" required>
            <input
              className="bcl-input font-mono"
              value={gForm.deviceImei}
              onChange={(e) => setGForm((f) => ({ ...f, deviceImei: e.target.value }))}
              placeholder="358480081234999"
              required
            />
          </FormField>
          <FormField label="Telematics Provider">
            <select
              className="bcl-input"
              value={gForm.provider}
              onChange={(e) => setGForm((f) => ({ ...f, provider: e.target.value }))}
            >
              <option value="TELTONIKA">Teltonika</option>
              <option value="TRACCAR">Traccar</option>
              <option value="QUECLINK">Queclink</option>
              <option value="GENERIC_WEBHOOK">Generic HTTP Webhook</option>
            </select>
          </FormField>
          <FormField label="Linked Vehicle">
            <select
              className="bcl-input"
              value={gForm.vehicleId}
              onChange={(e) => setGForm((f) => ({ ...f, vehicleId: e.target.value }))}
            >
              <option value="">Unlinked</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registrationNo}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Unit Label">
            <input
              className="bcl-input"
              value={gForm.label}
              onChange={(e) => setGForm((f) => ({ ...f, label: e.target.value }))}
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setGpsModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Registering...' : 'Register Unit'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Push Manual GPS Coordinate Test Modal */}
      <Modal
        open={Boolean(pingModal)}
        onClose={() => setPingModal(null)}
        title={`Ingest GPS Telemetry — ${pingModal?.vehicleReg || pingModal?.deviceImei}`}
        subtitle="Broadcasts live coordinates to the dashboard map and active shipment room"
      >
        <form onSubmit={handlePushGpsPing} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Latitude" required>
              <input
                type="number"
                step="any"
                className="bcl-input font-mono"
                value={pingForm.latitude}
                onChange={(e) => setPingForm((f) => ({ ...f, latitude: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Longitude" required>
              <input
                type="number"
                step="any"
                className="bcl-input font-mono"
                value={pingForm.longitude}
                onChange={(e) => setPingForm((f) => ({ ...f, longitude: e.target.value }))}
                required
              />
            </FormField>
            <FormField label="Speed (km/h)">
              <input
                type="number"
                step="any"
                className="bcl-input font-mono"
                value={pingForm.speedKmh}
                onChange={(e) => setPingForm((f) => ({ ...f, speedKmh: e.target.value }))}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setPingModal(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Sending...' : 'Ingest Coordinate Ping'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
