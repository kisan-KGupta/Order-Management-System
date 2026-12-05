import { useAccountSummary } from './useAccountSummary.ts';

export function ActivityChart() {
  const { data, error } = useAccountSummary();
  const totalWeek = data?.activity.reduce((sum, day) => sum + day.count, 0) ?? 0;
  const largest = Math.max(1, ...(data?.activity.map((day) => day.count) ?? []));

  return (
    <section className="activity-chart">
      <div className="section-title">
        <h2>Order activity</h2>
        <small>Last 7 days · UTC</small>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Loading activity…</p>
      ) : totalWeek === 0 ? (
        <div className="state-box muted" style={{ minHeight: 168, display: 'grid', placeItems: 'center' }}>
          No orders recorded in the last 7 days.
        </div>
      ) : (
        <div className="plot">
          {data.activity.map(({ day, count }, index) => (
            <div className="plot-column" key={day} title={`${day} · ${count} order${count === 1 ? '' : 's'}`}>
              <div className="bar-space">
                <span className="bar-count">{count}</span>
                <div
                  className={'bar ' + (index === 6 ? 'latest' : '')}
                  style={{ height: (count / largest) * 76 + '%' }}
                />
              </div>
              <small>
                {new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', {
                  weekday: 'short',
                  timeZone: 'UTC',
                })}
              </small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
