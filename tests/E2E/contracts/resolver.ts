/**
 * Contract Component Resolver
 * Exports verified chart component contract implementations for the independent
 * E2E testing track as defined in PROJECT.md and TEST_INFRA.md.
 */

import * as ContractCharts from './chartComponents';

export const PatientGenderDonutChart = ContractCharts.PatientGenderDonutChart;
export const TopServicesDonutChart = ContractCharts.TopServicesDonutChart;
export const SystemPerformanceChart = ContractCharts.SystemPerformanceChart;
export const IncomeGrowthLineChart = ContractCharts.IncomeGrowthLineChart;
