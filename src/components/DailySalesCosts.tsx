import React, { useState, useEffect } from 'react';
import { TrendingUp, TrendingDown, DollarSign, ShoppingCart, Calendar, BarChart3 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { logError } from '../lib/log';

interface DailyData {
  date: string;
  sales: number;
  costs: number;
  profit: number;
  salesCount: number;
  costCount: number;
}

interface ComparisonData {
  current: DailyData;
  previous: DailyData;
  change: {
    sales: number;
    costs: number;
    profit: number;
    salesCount: number;
    costCount: number;
  };
  percentage: {
    sales: number;
    costs: number;
    profit: number;
    salesCount: number;
    costCount: number;
  };
}

const DailySalesCosts: React.FC = () => {
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [comparisonData, setComparisonData] = useState<ComparisonData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchDailyData();
  }, [selectedDate]);

  // نهاية يوم (23:59:59.999) ونهايته كتاريخ ISO، لفلترة الحقول من نوع date
  const dayKey = (d: Date) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x.toISOString().split('T')[0];
  };

  const startOfDay = (d: Date | string) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  };

  /** نهاية مدة الحساب: تاريخ الشراء + عدد الشهور */
  const addMonths = (d: Date, months: number) => {
    const x = new Date(d);
    x.setMonth(x.getMonth() + months);
    return x;
  };

  /**
   * إيراد يوم: الفواتير المدفوعة بتاريخ الدفع (paid_date)، مش بتاريخ إنشائها.
   * الفواتير القديمة اللي اتدفعت قبل ما نبدأ نسجل paid_date بتتحسب بتاريخ إنشائها.
   */
  const salesForDay = async (day: Date) => {
    const key = dayKey(day);
    const start = startOfDay(day);
    const end = new Date(start);
    end.setHours(23, 59, 59, 999);

    const [byPaidDate, noPaidDate] = await Promise.all([
      supabase
        .from('invoices')
        .select('amount, total_amount, paid_date')
        .eq('status', 'paid')
        .gte('paid_date', key)
        .lte('paid_date', key),
      supabase
        .from('invoices')
        .select('amount, total_amount, paid_date')
        .eq('status', 'paid')
        .is('paid_date', null)
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString()),
    ]);

    if (byPaidDate.error) throw new Error(`خطأ في جلب بيانات المبيعات: ${byPaidDate.error.message}`);
    if (noPaidDate.error) throw new Error(`خطأ في جلب بيانات المبيعات: ${noPaidDate.error.message}`);

    const rows = [...(byPaidDate.data || []), ...(noPaidDate.data || [])];
    const total = rows.reduce((sum, item) => sum + Number(item.total_amount ?? item.amount ?? 0), 0);
    return { total, count: rows.length };
  };

  /**
   * تكلفة يوم: سعر الحساب بيتوزّع على مدة الحساب كلها (سعر ÷ عدد أيام المدة).
   * قبل كده كانت التكلفة كلها بتتحسب يوم الشراء، فيوم الشراء يطلع خسارة ضخمة
   * وباقي المدة بلا تكلفة، وده ما يطابقش تقرير الأرباح اللي بيوزّعها على الشهور.
   * الحساب اللي بلا مدة (بلا duration_months) تكلفته يوم الشراء زي ما هي.
   */
  const costsForDay = (purchases: any[], day: Date) => {
    const target = startOfDay(day).getTime();
    let total = 0;
    let count = 0;

    for (const purchase of purchases) {
      const price = Number(purchase.purchase_price) || 0;
      if (price <= 0) continue;

      const start = startOfDay(purchase.purchase_date);
      const months = Number(purchase.duration_months) || 0;
      let share = 0;

      if (months > 0) {
        const end = addMonths(start, months);
        const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
        if (target >= start.getTime() && target < end.getTime()) share = price / days;
      } else if (target === start.getTime()) {
        share = price;
      }

      if (share > 0) {
        total += share;
        count += 1;
      }
    }

    return { total, count };
  };

  const fetchDailyData = async () => {
    try {
      setLoading(true);
      setError(null);

      const currentDate = new Date(selectedDate);
      const previousDate = new Date(currentDate);
      previousDate.setDate(previousDate.getDate() - 1);

      // كل المشتريات مرة واحدة: التكلفة بتتحسب منها لكل يوم على حدة
      const { data: purchases, error: purchasesError } = await supabase
        .from('purchases')
        .select('purchase_price, purchase_date, duration_months');
      if (purchasesError) {
        throw new Error(`خطأ في جلب بيانات التكاليف: ${purchasesError.message}`);
      }

      const [currentSales, previousSales] = await Promise.all([
        salesForDay(currentDate),
        salesForDay(previousDate),
      ]);

      const currentCosts = costsForDay(purchases || [], currentDate);
      const previousCosts = costsForDay(purchases || [], previousDate);

      const currentData: DailyData = {
        date: selectedDate,
        sales: currentSales.total,
        costs: currentCosts.total,
        profit: currentSales.total - currentCosts.total,
        salesCount: currentSales.count,
        costCount: currentCosts.count,
      };

      const previousData: DailyData = {
        date: dayKey(previousDate),
        sales: previousSales.total,
        costs: previousCosts.total,
        profit: previousSales.total - previousCosts.total,
        salesCount: previousSales.count,
        costCount: previousCosts.count,
      };

      const change = {
        sales: currentData.sales - previousData.sales,
        costs: currentData.costs - previousData.costs,
        profit: currentData.profit - previousData.profit,
        salesCount: currentData.salesCount - previousData.salesCount,
        costCount: currentData.costCount - previousData.costCount,
      };

      const percentage = {
        sales: previousData.sales > 0 ? ((change.sales / previousData.sales) * 100) : 0,
        costs: previousData.costs > 0 ? ((change.costs / previousData.costs) * 100) : 0,
        profit: previousData.profit !== 0 ? ((change.profit / Math.abs(previousData.profit)) * 100) : 0,
        salesCount: previousData.salesCount > 0 ? ((change.salesCount / previousData.salesCount) * 100) : 0,
        costCount: previousData.costCount > 0 ? ((change.costCount / previousData.costCount) * 100) : 0,
      };

      setComparisonData({
        current: currentData,
        previous: previousData,
        change,
        percentage,
      });
    } catch (err) {
      logError('Error in fetchDailyData:', err);
      const errorMessage = err instanceof Error ? err.message : 'حدث خطأ أثناء جلب البيانات';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('ar-SA-u-nu-latn', {
      style: 'currency',
      currency: 'SAR',
    }).format(amount);
  };

  const formatPercentage = (value: number) => {
    return `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;
  };

  const getChangeIcon = (value: number) => {
    if (value > 0) return <TrendingUp className="w-4 h-4 text-green-500" />;
    if (value < 0) return <TrendingDown className="w-4 h-4 text-red-500" />;
    return null;
  };

  const getChangeColor = (value: number, isPositive: boolean = true) => {
    if (value > 0) return isPositive ? 'text-green-600' : 'text-red-600';
    if (value < 0) return isPositive ? 'text-red-600' : 'text-green-600';
    return 'text-gray-600';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">جاري تحميل البيانات...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
        <p className="text-red-600 mb-4">{error}</p>
        <button
          onClick={fetchDailyData}
          className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3 space-x-reverse">
          <BarChart3 className="w-8 h-8 text-blue-600" />
          <div>
            <h1 className="text-2xl font-bold text-gray-900">المبيعات والتكاليف اليومية</h1>
            <p className="text-gray-600">مقارنة شاملة مع اليوم السابق</p>
            <p className="text-xs text-gray-500 mt-1">
              الإيراد محسوب بتاريخ الدفع، والتكلفة موزّعة على مدة الحساب (سعر الحساب ÷ عدد أيام مدته) — نفس أساس تقرير الأرباح.
            </p>
          </div>
        </div>
        
        <div className="flex items-center space-x-3 space-x-reverse">
          <Calendar className="w-5 h-5 text-gray-500" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
      </div>

      {comparisonData && (
        <>
          {/* Current Day Summary */}
          <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            {/* Sales */}
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-2 space-x-reverse">
                  <DollarSign className="w-6 h-6 text-green-600" />
                  <span className="text-sm font-medium text-gray-600">المبيعات</span>
                </div>
                {getChangeIcon(comparisonData.change.sales)}
              </div>
              <div className="space-y-2">
                <p className="text-xl sm:text-2xl font-bold text-gray-900">
                  {formatCurrency(comparisonData.current.sales)}
                </p>
                <div className="flex items-center space-x-2 space-x-reverse">
                  <span className={`text-sm font-medium ${getChangeColor(comparisonData.change.sales)}`}>
                    {formatPercentage(comparisonData.percentage.sales)}
                  </span>
                  <span className="text-sm text-gray-500">
                    مقارنة بالأمس
                  </span>
                </div>
              </div>
            </div>

            {/* Costs */}
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-2 space-x-reverse">
                  <ShoppingCart className="w-6 h-6 text-red-600" />
                  <span className="text-sm font-medium text-gray-600">التكاليف</span>
                </div>
                {getChangeIcon(comparisonData.change.costs)}
              </div>
              <div className="space-y-2">
                <p className="text-xl sm:text-2xl font-bold text-gray-900">
                  {formatCurrency(comparisonData.current.costs)}
                </p>
                <div className="flex items-center space-x-2 space-x-reverse">
                  <span className={`text-sm font-medium ${getChangeColor(comparisonData.change.costs, false)}`}>
                    {formatPercentage(comparisonData.percentage.costs)}
                  </span>
                  <span className="text-sm text-gray-500">
                    مقارنة بالأمس
                  </span>
                </div>
              </div>
            </div>

            {/* Profit */}
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-2 space-x-reverse">
                  <TrendingUp className="w-6 h-6 text-blue-600" />
                  <span className="text-sm font-medium text-gray-600">الربح</span>
                </div>
                {getChangeIcon(comparisonData.change.profit)}
              </div>
              <div className="space-y-2">
                <p className={`text-xl sm:text-2xl font-bold ${getChangeColor(comparisonData.current.profit)}`}>
                  {formatCurrency(comparisonData.current.profit)}
                </p>
                <div className="flex items-center space-x-2 space-x-reverse">
                  <span className={`text-sm font-medium ${getChangeColor(comparisonData.change.profit)}`}>
                    {formatPercentage(comparisonData.percentage.profit)}
                  </span>
                  <span className="text-sm text-gray-500">
                    مقارنة بالأمس
                  </span>
                </div>
              </div>
            </div>

            {/* Transactions Count */}
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-2 space-x-reverse">
                  <BarChart3 className="w-6 h-6 text-purple-600" />
                  <span className="text-sm font-medium text-gray-600">عدد المعاملات</span>
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xl sm:text-2xl font-bold text-gray-900">
                  {comparisonData.current.salesCount + comparisonData.current.costCount}
                </p>
                <div className="text-sm text-gray-500">
                  {comparisonData.current.salesCount} مبيعات، {comparisonData.current.costCount} مشتريات
                </div>
              </div>
            </div>
          </div>

          {/* Detailed Comparison */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-6">مقارنة مفصلة مع اليوم السابق</h3>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Current Day */}
              <div>
                <h4 className="text-md font-medium text-gray-700 mb-4 text-center">
                  {new Date(comparisonData.current.date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                  })}
                </h4>
                
                <div className="space-y-4">
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">المبيعات:</span>
                    <span className="font-semibold text-green-600">
                      {formatCurrency(comparisonData.current.sales)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">التكاليف:</span>
                    <span className="font-semibold text-red-600">
                      {formatCurrency(comparisonData.current.costs)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">الربح:</span>
                    <span className={`font-semibold ${getChangeColor(comparisonData.current.profit)}`}>
                      {formatCurrency(comparisonData.current.profit)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">عدد المبيعات:</span>
                    <span className="font-semibold text-gray-900">
                      {comparisonData.current.salesCount}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">عدد المشتريات:</span>
                    <span className="font-semibold text-gray-900">
                      {comparisonData.current.costCount}
                    </span>
                  </div>
                </div>
              </div>

              {/* Previous Day */}
              <div>
                <h4 className="text-md font-medium text-gray-700 mb-4 text-center">
                  {new Date(comparisonData.previous.date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                  })}
                </h4>
                
                <div className="space-y-4">
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">المبيعات:</span>
                    <span className="font-semibold text-green-600">
                      {formatCurrency(comparisonData.previous.sales)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">التكاليف:</span>
                    <span className="font-semibold text-red-600">
                      {formatCurrency(comparisonData.previous.costs)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">الربح:</span>
                    <span className={`font-semibold ${getChangeColor(comparisonData.previous.profit)}`}>
                      {formatCurrency(comparisonData.previous.profit)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">عدد المبيعات:</span>
                    <span className="font-semibold text-gray-900">
                      {comparisonData.previous.salesCount}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <span className="text-gray-600">عدد المشتريات:</span>
                    <span className="font-semibold text-gray-900">
                      {comparisonData.previous.costCount}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Change Summary */}
            <div className="mt-8 pt-6 border-t border-gray-200">
              <h4 className="text-md font-medium text-gray-700 mb-4 text-center">ملخص التغييرات</h4>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="text-center p-4 bg-blue-50 rounded-lg">
                  <div className="flex items-center justify-center space-x-2 space-x-reverse mb-2">
                    {getChangeIcon(comparisonData.change.sales)}
                    <span className="text-sm font-medium text-gray-600">تغيير المبيعات</span>
                  </div>
                  <p className={`text-lg font-bold ${getChangeColor(comparisonData.change.sales)}`}>
                    {formatCurrency(comparisonData.change.sales)}
                  </p>
                  <p className="text-sm text-gray-500">
                    {formatPercentage(comparisonData.percentage.sales)}
                  </p>
                </div>

                <div className="text-center p-4 bg-red-50 rounded-lg">
                  <div className="flex items-center justify-center space-x-2 space-x-reverse mb-2">
                    {getChangeIcon(comparisonData.change.costs)}
                    <span className="text-sm font-medium text-gray-600">تغيير التكاليف</span>
                  </div>
                  <p className={`text-lg font-bold ${getChangeColor(comparisonData.change.costs, false)}`}>
                    {formatCurrency(comparisonData.change.costs)}
                  </p>
                  <p className="text-sm text-gray-500">
                    {formatPercentage(comparisonData.percentage.costs)}
                  </p>
                </div>

                <div className="text-center p-4 bg-green-50 rounded-lg">
                  <div className="flex items-center justify-center space-x-2 space-x-reverse mb-2">
                    {getChangeIcon(comparisonData.change.profit)}
                    <span className="text-sm font-medium text-gray-600">تغيير الربح</span>
                  </div>
                  <p className={`text-lg font-bold ${getChangeColor(comparisonData.change.profit)}`}>
                    {formatCurrency(comparisonData.change.profit)}
                  </p>
                  <p className="text-sm text-gray-500">
                    {formatPercentage(comparisonData.percentage.profit)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default DailySalesCosts;
