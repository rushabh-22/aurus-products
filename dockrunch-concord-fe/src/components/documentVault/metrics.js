import { ResponsiveContainer, RadialBarChart, RadialBar, PolarAngleAxis } from 'recharts';
import { useResults } from '@/context/ResultsContext';

const RadialMetric = ({ title, value, max, color }) => {
    const percentage = Math.min(100, Math.max(0, (value / max) * 100));
    const isCaseReadiness = title === 'Case Readiness';

    const data = [{ name: "Value", value: percentage, fill: color }];

    return (
        <div className="bg-white border border-gray-200 rounded-lg p-3 flex flex-col items-center gap-3 min-w-0">
            <div className="shrink-0">
                <ResponsiveContainer width={94} height={94}>
                    <RadialBarChart
                        data={data}
                        cx="50%"
                        cy="50%"
                        innerRadius="55%"
                        outerRadius="90%"
                        startAngle={90}
                        endAngle={450}
                        margin={0}
                    >
                        <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
                        <RadialBar
                            dataKey="value"
                            cornerRadius={2}
                            background={{ fill: "#e5e7eb" }}
                        />
                    </RadialBarChart>
                </ResponsiveContainer>
            </div>

            <div className="min-w-0 flex-1 flex flex-col items-center gap-1">
                <h3 className="text-[15px] font-semibold text-gray-700 leading-tight">{title}</h3>
                <div className=" flex items-baseline gap-1">
                    <p className="text-base font-bold text-gray-900">{value}</p>
                    {!isCaseReadiness && <p className="text-sm text-gray-500">/ {max}</p>}
                </div>
            </div>
        </div>
    );
};

const Metrics = () => {

    const { metricsData } = useResults();

    return (
        <div className="w-full bg-white border border-gray-200 rounded-lg p-2">
            <div className="grid grid-cols-4 gap-2">
                {metricsData.map((metric) => (
                    <RadialMetric
                        key={metric.title}
                        title={metric.title}
                        value={metric.value}
                        max={metric.max}
                        color={metric.color}
                    />
                ))}
            </div>
        </div>
    )
};

export default Metrics;
