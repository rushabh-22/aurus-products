import {
    PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend,
    BarChart, Bar, XAxis, YAxis, CartesianGrid
} from 'recharts';
import styles from '@/styles/dashboard.module.css';

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#AF19FF', '#FF1943'];

const MetricCard = ({ title, value }) => (
    <div className={styles.metricCard}>
        <h3 className={styles.metricTitle}>{title}</h3>
        <p className={styles.metricValue}>{value}</p>
    </div>
);

const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
        const item = payload[0];
        const value = item.value;

        if (label) {
            return (
                <div className={styles.customTooltip}>
                    <p className="label">{`${label}`}</p>
                    <p className="desc">{`Count: ${value}`}</p>
                </div>
            );
        }

        return (
            <div className={styles.customTooltip}>
                <p className="label">{`${item.name}: ${value}`}</p>
            </div>
        );
    }
    return null;
};

const RADIAN = Math.PI / 180;
const renderCustomizedLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, percent, name, fill }) => {
    const sin = Math.sin(-midAngle * RADIAN);
    const cos = Math.cos(-midAngle * RADIAN);
    const sx = cx + (outerRadius + 10) * cos;
    const sy = cy + (outerRadius + 10) * sin;
    const mx = cx + (outerRadius + 20) * cos;
    const my = cy + (outerRadius + 20) * sin;
    const ex = mx + (cos >= 0 ? 1 : -1) * 12;
    const ey = my;
    const textAnchor = cos >= 0 ? 'start' : 'end';

    return (
        <g>
            <path d={`M${sx},${sy}L${mx},${my}L${ex},${ey}`} stroke={fill} fill="none" />
            <circle cx={ex} cy={ey} r={2} fill={fill} stroke="none" />
            <text
                x={ex + (cos >= 0 ? 1 : -1) * 8} y={ey}
                textAnchor={textAnchor} fill={fill}
                dominantBaseline="central"
            >
                {`${name} ${(percent * 100).toFixed(0)}%`}
            </text>
        </g>
    );
};

const DashboardMetrics = ({ loans }) => {
    if (!loans || loans.length === 0) {
        return null;
    }

    const totalLoans = loans.length;
    const totalLoanAmountRaw = loans.reduce((acc, loan) => {
        const amount = parseInt(loan.amount);
        return acc + (isNaN(amount) ? 0 : amount);
    }, 0);

    const totalLoanAmountFormatted = totalLoanAmountRaw.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    const averageLoanAmount = (totalLoans > 0 ? totalLoanAmountRaw / totalLoans : 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
    const newApplications = loans.filter(loan => loan.status === 'New').length;

    const inProgressCount = loans.filter(loan => loan.status === 'In Progress').length;
    const inProgressPercentage = totalLoans > 0 ? Math.round((inProgressCount / totalLoans) * 100) : 0;
    const newPercentage = totalLoans > 0 ? Math.round((newApplications / totalLoans) * 100) : 0;


    return (
        <div className={styles.fixedMetricsBar}>
            <div className={styles.metricItem}>
                <span className={styles.metricLabel}>Total Loans</span>
                <span className={styles.metricValue}>{totalLoans}</span>
            </div>
            <div className={styles.metricSeparator}></div>
            <div className={styles.metricItem}>
                <span className={styles.metricLabel}>Total Amount</span>
                <span className={styles.metricValue}>{totalLoanAmountFormatted}</span>
            </div>
            <div className={styles.metricSeparator}></div>
            <div className={styles.metricItem}>
                <span className={styles.metricLabel}>Avg Amount</span>
                <span className={styles.metricValue}>{averageLoanAmount}</span>
            </div>
            <div className={styles.metricSeparator}></div>
            <div className={styles.metricItem}>
                <span className={styles.metricLabel}>New Applications</span>
                <span className={styles.metricValue}>{newApplications}</span>
            </div>
            <div className={styles.metricSeparator}></div>
            <div className={styles.metricItem}>
                <span className={styles.metricLabel}>In Progress</span>
                <span className={styles.metricValue}>{`${inProgressPercentage}%`}</span>
                <span className={`${styles.metricTrend} ${styles.positive}`}>+5%</span>
            </div>
            <div className={styles.metricSeparator}></div>
            <div className={styles.metricItem}>
                <span className={styles.metricLabel}>New</span>
                <span className={styles.metricValue}>{`${newPercentage}%`}</span>
            </div>
        </div>
    );
};

export default DashboardMetrics;