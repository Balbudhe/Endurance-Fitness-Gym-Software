import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../../services/api';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import Skeleton from '../../components/common/Skeleton';
import DataTable from '../../components/tables/DataTable';
import { statusBadge } from '../../components/common/Badge';
import { formatDate, formatDateTime } from '../../utils/format';
import AttendanceLocation from '../../components/attendance/AttendanceLocation';
import MobileCard, { MobileCardHeader, MobileCardMeta } from '../../components/mobile/MobileCard';

export default function BranchDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get(`/branches/${id}/overview`).then(({ data: d }) => setData(d));
  }, [id]);

  if (!data) return <Skeleton rows={8} />;
  const item = data.item;
  const counts = item.counts || {};

  return (
    <div>
      <PageHeader title={item.name} subtitle={`${item.city || ''} ${item.branchCode || ''}`} />
      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
        <p className="font-medium text-slate-900">Check-in geofence</p>
        {item.location?.lat != null ? (
          <div className="mt-1">
            <p>
              GPS {Number(item.location.lat).toFixed(5)}, {Number(item.location.lng).toFixed(5)}
              {' · '}
              radius {item.geofenceMeters || 200}m
              {item.location.address ? ` · ${item.location.address}` : ''}
            </p>
            {item.location.mapsUrl ? (
              <a
                href={item.location.mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-block text-sm font-medium text-brand-700 underline"
              >
                Open in Google Maps
              </a>
            ) : (
              <a
                href={`https://www.google.com/maps?q=${item.location.lat},${item.location.lng}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-block text-sm font-medium text-brand-700 underline"
              >
                Open in Google Maps
              </a>
            )}
          </div>
        ) : (
          <p className="mt-1 text-amber-700">
            No GPS set yet. Edit the branch and use current location or a Google Maps link.
          </p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Total Members" value={counts.members} />
        <StatCard label="Active Members" value={counts.activeMembers} />
        <StatCard label="Expiring" value={counts.expiringMembers} />
        <StatCard label="Expired" value={counts.expiredMembers} />
        <StatCard label="Total Trainers" value={counts.trainers} />
        <StatCard label="Present Today" value={counts.presentToday} />
      </div>
      <h2 className="mb-3 mt-8 text-sm font-semibold">Membership status</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Active" value={data.membershipStatus?.active} />
        <StatCard label="Expiring" value={data.membershipStatus?.expiring} />
        <StatCard label="Expired" value={data.membershipStatus?.expired} />
      </div>
      <h2 className="mb-3 mt-8 text-sm font-semibold">Recent admissions</h2>
      <DataTable
        rows={data.recentAdmissions}
        columns={[
          { key: 'name', header: 'Member' },
          { key: 'added', header: 'Added By', render: (r) => r.createdByTrainerId?.name || 'Owner' },
          { key: 'date', header: 'Date', render: (r) => formatDate(r.createdAt) },
        ]}
      />
      <h2 className="mb-3 mt-8 text-sm font-semibold">Trainer attendance today</h2>
      <DataTable
        rows={data.attendance}
        mobileRender={(r) => (
          <MobileCard>
            <MobileCardHeader
              title={r.trainerId?.name || 'Trainer'}
              meta={statusBadge(r.status)}
            />
            <MobileCardMeta
              items={[
                { label: 'Check In', value: formatDateTime(r.checkInTime) },
                { label: 'Location', value: r.checkInLocation ? `${r.checkInLocation.lat ?? ''}, ${r.checkInLocation.lng ?? ''}` : '—' },
              ]}
            />
          </MobileCard>
        )}
        columns={[
          { key: 'trainer', header: 'Trainer', render: (r) => r.trainerId?.name },
          {
            key: 'in',
            header: 'Check In',
            render: (r) => (
              <div className="min-w-0 sm:min-w-[180px]">
                <div>{formatDateTime(r.checkInTime)}</div>
                <AttendanceLocation location={r.checkInLocation} compact />
              </div>
            ),
          },
          { key: 'status', header: 'Status', render: (r) => statusBadge(r.status) },
        ]}
      />
    </div>
  );
}
