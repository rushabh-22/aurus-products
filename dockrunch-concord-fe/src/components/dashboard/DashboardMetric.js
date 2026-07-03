import {
    PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
    BarChart, Bar, XAxis, YAxis, CartesianGrid
} from 'recharts';

import styles from '@/styles/dashboard.module.css';

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#AF19FF', '#FF1943'];

const MetricCard = ({ title, value }) => (
    <div className="bg-white border border-gray-200 rounded px-2 py-1.5 flex-1 min-w-0">
        <h3 className="text-[12px] font-bold text-gray-700 truncate">{title}</h3>
        <p className="text-[14px] font-semibold text-gray-900 truncate">{value}</p>
    </div>
);

const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
        const item = payload[0];
        const value = item.value;

        if (label) {
            return (
                <div className="bg-black bg-opacity-80 text-white px-2 py-1 rounded text-md">
                    <p>{`${label}`}</p>
                    <p>{`Count: ${value}`}</p>
                </div>
            );
        }

        return (
            <div className="bg-black bg-opacity-80 text-white px-2 py-1 rounded text-md">
                <p>{`${item.name}: ${value}`}</p>
            </div>
        );
    }
    return null;
};

const RADIAN = Math.PI / 180;
const renderCustomizedLabel = ({
    cx, cy, midAngle, innerRadius, outerRadius, percent, name, fill
}) => {
    const sin = Math.sin(-midAngle * RADIAN);
    const cos = Math.cos(-midAngle * RADIAN);
    const sx = cx + (outerRadius + 8) * cos;
    const sy = cy + (outerRadius + 8) * sin;
    const mx = cx + (outerRadius + 15) * cos;
    const my = cy + (outerRadius + 15) * sin;
    const ex = mx + (cos >= 0 ? 1 : -1) * 10;
    const ey = my;
    const textAnchor = cos >= 0 ? "start" : "end";

    return (
        <g>
            <path d={`M${sx},${sy}L${mx},${my}L${ex},${ey}`} stroke={fill} fill="none" strokeWidth={0.5} />
            <circle cx={ex} cy={ey} r={1.5} fill={fill} stroke="none" />
            <text
                x={ex + (cos >= 0 ? 1 : -1) * 6}
                y={ey}
                textAnchor={textAnchor}
                fill={fill}
                dominantBaseline="central"
                style={{ fontSize: "7px", fontWeight: 500 }}
            >
                {`${name} ${(percent * 100).toFixed(0)}%`}
            </text>
        </g>
    );
};

const DashboardMetrics = ({ loans }) => {
    if (!loans || loans.length === 0) {
        return (
            <div className={styles.dashboardMetrics}>
                <h2>Dashboard Metrics</h2>
                <p>No loan data available to display metrics.</p>
            </div>
        );
    }

    const totalLoans = loans.length;
    const totalLoanAmountRaw = loans.reduce((acc, loan) => {
        const amount = parseInt(loan.amount);
        return acc + (isNaN(amount) ? 0 : amount);
    }, 0);

    const totalLoanAmountFormatted = totalLoanAmountRaw.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    const averageLoanAmount = (totalLoans > 0 ? totalLoanAmountRaw / totalLoans : 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    const newApplications = loans.filter(loan => loan.status === 'New').length;

    // Hardcoded demo values so every scenario remains visible.
    const statusData = [
        { name: 'New', value: 38 },
        { name: 'In Progress', value: 46 },
        { name: 'Closing', value: 29 },
        { name: 'Funded', value: 57 }
    ];

    const sourceCounts = loans.reduce((acc, loan) => {
        acc[loan.system] = (acc[loan.system] || 0) + 1;
        return acc;
    }, {});

    const sourceData = Object.keys(sourceCounts).map(source => ({
        name: source,
        value: sourceCounts[source]
    }));

    const loanAmountData = loans.map(loan => parseInt(loan.amount));
    const amountBins = {
        '< $250k': 0,
        '$250k - $500k': 0,
        '$500k - $750k': 0,
        '$750k - $1M': 0,
        '> $1M': 0,
    };
    loanAmountData.forEach(amount => {
        if (isNaN(amount)) return;
        if (amount < 250000) amountBins['< $250k']++;
        else if (amount < 500000) amountBins['$250k - $500k']++;
        else if (amount < 750000) amountBins['$500k - $750k']++;
        else if (amount < 1000000) amountBins['$750k - $1M']++;
        else amountBins['> $1M']++;
    });

    const amountDistributionData = Object.keys(amountBins).map(key => ({
        name: key,
        'Number of Loans': amountBins[key],
    }));

    const pipelineAgingData = [
        { name: '< 30 Days', value: 42 },
        { name: '30-45 Days', value: 36 },
        { name: '> 45 Days', value: 22 }
    ];
    const averageDaysInPipeline = 34;

    const closeRate = 76;
    const closeRateLabel = 'Strong';
    const closeRateColor = '#10b981';
    const closeRateData = [
        { name: 'Closed', value: closeRate },
        { name: 'Remaining', value: 100 - closeRate }
    ];

    return (
        <div className="w-full p-0 m-0">
            {/* Top KPI Cards - Minimal Spacing */}
            <div className="flex gap-1 p-2">
                <MetricCard title="Total Loans" value={totalLoans} />
                <MetricCard title="Total Loan Amount" value={totalLoanAmountFormatted} />
                <MetricCard title="Avg Loan Amount" value={averageLoanAmount} />
                <MetricCard title="New Apps" value={newApplications} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-1 p-2">
                {/* Pipeline Status Pie Chart */}
                <div className="bg-white border border-gray-200 rounded p-1.5 flex flex-col">
                    <h3 className="text-[15px] font-bold text-gray-800 text-center leading-tight mb-0.5">Pipeline Status</h3>
                    <ResponsiveContainer width="100%" height={110}>
                        <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 50 }}>
                            <Pie
                                data={statusData}
                                cx="50%"
                                cy="50%"
                                labelLine={false}
                                outerRadius={38}
                                dataKey="value"
                                label={renderCustomizedLabel}
                            >
                                {statusData.map((e, i) => (
                                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                                ))}
                            </Pie>
                            <Tooltip content={<CustomTooltip />} />
                        </PieChart>
                    </ResponsiveContainer>
                </div>

                {/* Source Pie Chart */}
                <div className="bg-white border border-gray-200 rounded p-1.5 flex flex-col">
                    <h3 className="text-[15px] font-bold text-gray-800 text-center leading-tight mb-0.5">Source</h3>
                    <ResponsiveContainer width="100%" height={110}>
                        <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 50 }}>
                            <Pie
                                data={sourceData}
                                cx="50%"
                                cy="50%"
                                outerRadius={38}
                                dataKey="value"
                                labelLine={false}
                                label={renderCustomizedLabel}
                            >
                                {sourceData.map((e, i) => (
                                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                                ))}
                            </Pie>
                            <Tooltip content={<CustomTooltip />} />
                        </PieChart>
                    </ResponsiveContainer>
                </div>

                {/* Amount Distribution Bar Chart */}
                <div className="bg-white border border-gray-200 rounded p-1.5 flex flex-col">
                    <h3 className="text-[15px] font-bold text-gray-800 text-center leading-tight mb-0.5">Loan Volume Mix</h3>
                    <ResponsiveContainer width="100%" height={110}>
                        <BarChart 
                            data={amountDistributionData} 
                            margin={{ top: 2, right: 2, left: -15, bottom: 2 }}
                        >
                            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                            <XAxis dataKey="name" tick={{ fontSize: 12 }} tickLine={false} height={20} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} width={20} />
                            <Tooltip content={<CustomTooltip />} />
                            <Bar 
                                dataKey="Number of Loans" 
                                fill="#8884d8" 
                                radius={[2, 2, 0, 0]}
                                animationDuration={600}
                            />
                        </BarChart>
                    </ResponsiveContainer>
                </div>

                {/* Average Days in Pipeline - Doughnut */}
                <div className="bg-white border border-gray-200 rounded p-1.5 flex flex-col">
                    <h3 className="text-[15px] font-bold text-gray-800 text-center leading-tight mb-0.5">Avg Days in Pipeline</h3>
                    <div className="relative">
                        <ResponsiveContainer width="100%" height={110}>
                            <PieChart>
                                <Pie
                                    data={pipelineAgingData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={24}
                                    outerRadius={38}
                                    dataKey="value"
                                >
                                    {pipelineAgingData.map((entry, idx) => (
                                        <Cell key={`aging-${idx}`} fill={['#22c55e', '#f59e0b', '#ef4444'][idx]} />
                                    ))}
                                </Pie>
                                <Tooltip content={<CustomTooltip />} />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <span className="text-[11px] font-bold text-gray-800">{averageDaysInPipeline}d</span>
                        </div>
                    </div>
                    <p className="text-[10px] text-gray-600 text-center mt-0.5">Avg age in pipeline</p>
                </div>

                {/* Close Rate - Doughnut */}
                <div className="bg-white border border-gray-200 rounded p-1.5 flex flex-col">
                    <h3 className="text-[15px] font-bold text-gray-800 text-center leading-tight mb-0.5">Close Rate</h3>
                    <div className="relative">
                        <ResponsiveContainer width="100%" height={110}>
                            <PieChart>
                                <Pie
                                    data={closeRateData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={24}
                                    outerRadius={38}
                                    dataKey="value"
                                >
                                    <Cell fill={closeRateColor} />
                                    <Cell fill="#e5e7eb" />
                                </Pie>
                                <Tooltip content={<CustomTooltip />} />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <span className="text-[11px] font-bold text-gray-800">{closeRate}%</span>
                        </div>
                    </div>
                    <p className="text-[10px] text-center mt-0.5 font-medium" style={{ color: closeRateColor }}>{closeRateLabel}</p>
                </div>
            </div>
        </div>
    );
}

export default DashboardMetrics;
